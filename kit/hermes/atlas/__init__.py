"""Plugin «atlas» para Hermes: recuerdo automático de Atlas, la memoria compartida del equipo, sin quitar el proveedor de
memoria. Antes se llamaba «cerebro» (B6).

Hermes admite un solo proveedor de memoria externo a la vez («Only one external provider can be active at a time»,
https://hermes-agent.nousresearch.com/docs/user-guide/features/memory-providers) y en este equipo ese sitio es de
Engram. Por eso esto es un plugin general (kind: standalone) que trabaja con hooks:
  * pre_llm_call: en el primer turno, proyecto del repositorio + contexto + sesión; en cada turno, apunta la
    petición en el rastro privado y trae lo relevante (se añade al mensaje del turno);
  * post_llm_call: guarda en memoria del proceso la última respuesta;
  * subagent_stop, post_compaction y on_session_finalize: lo que copian sin el agente (resultado del subagente, última
    respuesta, cierre) va al rastro privado de la sesión, nunca a un proyecto (revisión B2, G1); tras compactar, el turno
    siguiente le recuerda al agente que guarde con episode_save lo que falte.
Qué sesión de Atlas va con cada sesión de Hermes se guarda en el perfil (get_hermes_home()/atlas/sesiones.json, 0600, sin
la clave): una recarga del plugin no pierde el cierre. La primera vez que carga, el archivo del nombre de antes
(get_hermes_home()/cerebro/sesiones.json) pasa a la carpeta de Atlas (B6).
La entrada solo se quita cuando session_end responde 2xx, 400,
401, 403 o 404; con un 5xx, sin red o sin clave, queda para un turno siguiente o para register() (B5). Al cargar, sin las
de más de 4 horas sin actividad y como mucho 100 (B5).
Una clave de solo lectura no abre sesión, pero trae el contexto (revisión B2, I2). Las herramientas de Atlas llegan por
MCP (mcp_servers.atlas, o mcp_servers.cerebro con el nombre de antes). Solo biblioteca estándar. Cada hook tiene 2 s
en total (no por llamada): si Atlas no responde a tiempo, devuelve lo que tenga o None y el turno sigue sin él (revisión B2, m3).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

TOPE_S = 2.0
PAUSA_S = 60.0
RESERVA_S = 0.5  # un cierre pendiente solo se reintenta si quedan 0,5 s o más del tope del turno (B5; revisión B4, I2)
INACTIVIDAD_S = 4 * 3600  # el servidor cierra una sesión tras 4 horas sin actividad (F35)
MAX_SESIONES = 100  # como mucho, entradas en sesiones.json (B5; revisión B4, m4)
# Pausa tras un fallo de red o un tiempo agotado (B3b), por dirección y clave (B4; revisión B3, I2): {(dirección, sha256 de
# la clave): hasta cuándo (time.monotonic)}. Con un Atlas caído, sus turnos siguen enseguida en vez de esperar 2 s, y los
# demás perfiles de un gateway con varios siguen con el suyo. La clave no se guarda: solo su huella.
_pausa: dict[tuple[str, str], float] = {}
_cerrojo = threading.Lock()
DISPARADORES = ("una decisión, una corrección o preferencia de la persona, un error resuelto con su causa, "
                "un descubrimiento o un intento fallido")
_PRIVADO = re.compile(r"<private>[\s\S]*?</private>", re.IGNORECASE)


class SinConfigurar(RuntimeError):
    """Falta la dirección o la clave de Atlas en este momento (por ejemplo, con el .env a medio cambiar)."""


def _leer_secreto(nombre: str) -> str:
    """Un valor del perfil de la sesión. Con Hermes, get_secret(): en un gateway que sirve varios perfiles
    (multiplex_profiles) las credenciales del perfil llegan por su ámbito, «never via os.environ»
    (website/docs/developer-guide/multiplexing-gateway.md del código de Hermes). Fuera de Hermes, el entorno."""
    try:
        from agent.secret_scope import get_secret
    except Exception:
        return os.environ.get(nombre) or ""
    try:
        return get_secret(nombre) or ""
    except Exception:
        return ""


def _casa() -> Path:
    """Carpeta del perfil de la sesión: get_hermes_home(), como el plugin de Engram (sigue al perfil activo también en un
    gateway con varios perfiles); fuera de Hermes, HERMES_HOME o ~/.hermes."""
    try:
        from hermes_constants import get_hermes_home
        return Path(get_hermes_home())
    except Exception:
        return Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")


# Variables de la configuración: las de Atlas y, si faltan, las de antes (B6), para quien ya lo tenía conectado como «cerebro».
NOMBRES = ("ATLAS_URL", "ATLAS_CLAVE", "MCP_ATLAS_API_KEY", "CEREBRO_URL", "CEREBRO_CLAVE", "MCP_CEREBRO_API_KEY")


def _config() -> tuple[str, str]:
    """ATLAS_URL y ATLAS_CLAVE (o MCP_ATLAS_API_KEY, la que guarda `hermes mcp add atlas`) del perfil: primero
    _leer_secreto() y, lo que falte, del .env de _casa(). Sin ellas valen las de antes: CEREBRO_URL, CEREBRO_CLAVE y
    MCP_CEREBRO_API_KEY, la de `hermes mcp add cerebro` (B6)."""
    valores = {n: v for n in NOMBRES if (v := _leer_secreto(n))}
    try:
        for linea in (_casa() / ".env").read_text().splitlines():
            if "=" in linea and not linea.lstrip().startswith("#"):
                k, v = linea.split("=", 1)
                valores.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    except OSError:
        pass
    url = (valores.get("ATLAS_URL") or valores.get("CEREBRO_URL") or "").rstrip("/")
    clave = (valores.get("ATLAS_CLAVE") or valores.get("MCP_ATLAS_API_KEY") or valores.get("CEREBRO_CLAVE")
             or valores.get("MCP_CEREBRO_API_KEY") or "")
    return url, clave


def _marca(url: str, clave: str) -> tuple[str, str]:
    """Entrada de la pausa: la dirección y la huella sha256 de la clave (nunca la clave)."""
    return url, hashlib.sha256(clave.encode()).hexdigest()


def _archivo_sesiones() -> Path:
    return _casa() / "atlas" / "sesiones.json"


def _migrar_sesiones() -> None:
    """La primera vez que carga, el archivo de sesiones del nombre de antes (get_hermes_home()/cerebro/sesiones.json) pasa a
    la carpeta de Atlas (B6). Si ya hay uno de Atlas, manda el de Atlas y el de antes no se toca."""
    viejo, nuevo = _casa() / "cerebro" / "sesiones.json", _archivo_sesiones()
    try:
        if viejo.is_file() and not nuevo.exists():
            nuevo.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            os.replace(viejo, nuevo)
    except OSError:
        pass


def _hora(entrada: dict) -> float:
    """Última actividad de una entrada (segundos de time.time()); 0 si no la tiene (archivos de antes de B5)."""
    try:
        return float(entrada.get("actividad") or 0)
    except (TypeError, ValueError):
        return 0.0


def _podar(datos: dict, ahora: float) -> dict:
    """Quita las entradas con más de 4 horas sin actividad (el servidor ya cerró esas sesiones por inactividad, F35) y,
    de las demás, deja como mucho las 100 más recientes (B5; revisión B4, m4)."""
    vivas = {sid: e for sid, e in datos.items() if isinstance(e, dict) and ahora - _hora(e) <= INACTIVIDAD_S}
    recientes = sorted(vivas, key=lambda sid: _hora(vivas[sid]), reverse=True)[:MAX_SESIONES]
    return {sid: vivas[sid] for sid in recientes}


def _cargar_sesiones() -> dict:
    """Mapa de sesiones guardado en el perfil: {sesión de Hermes: {session_id, recordar, cerrar, actividad}}. Sin archivo,
    vacío. Sin las de más de 4 horas sin actividad y como mucho las 100 más recientes (B5)."""
    _migrar_sesiones()
    try:
        datos = json.loads(_archivo_sesiones().read_text())
    except (OSError, ValueError):
        return {}
    if not isinstance(datos, dict):
        return {}
    return {sid: {"session_id": e.get("session_id"), "respuesta": "", "recordar": bool(e.get("recordar")), "cerrar": bool(e.get("cerrar")),
                  "actividad": _hora(e)} for sid, e in _podar(datos, time.time()).items()}


def _anotar(sid: str, estado: dict | None) -> None:
    """Apunta (o quita, con None) la sesión `sid` en el archivo del perfil sin tocar las demás entradas. Guarda solo el
    session_id de Atlas, dos marcas y la hora de la última actividad (ni la clave ni la conversación), en 0600 y con un
    cambio atómico. Al guardar, también poda: sin las de más de 4 horas y como mucho 100 (B5)."""
    with _cerrojo:
        try:
            ruta = _archivo_sesiones()
            try:
                datos = json.loads(ruta.read_text())
            except (OSError, ValueError):
                datos = {}
            if not isinstance(datos, dict):
                datos = {}
            if estado is None:
                datos.pop(sid, None)
            else:
                datos[sid] = {"session_id": estado["session_id"], "recordar": bool(estado["recordar"]), "cerrar": bool(estado.get("cerrar")),
                              "actividad": _hora(estado) or time.time()}
            datos = _podar(datos, time.time())
            ruta.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            temporal = ruta.parent / f".sesiones-{os.getpid()}-{threading.get_ident()}.tmp"
            fd = os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            os.fchmod(fd, 0o600)
            with os.fdopen(fd, "w") as f:
                json.dump(datos, f)
            os.replace(temporal, ruta)
        except OSError:
            pass


def herramienta(nombre: str, args: dict, fin: float | None = None) -> dict:
    """tools/call por MCP (JSON-RPC sobre HTTP). `fin`: hora (time.monotonic) en que se acaba el tiempo del hook; sin ella,
    TOPE_S desde ahora. Lanza si no queda tiempo, si no responde o si devuelve error (RuntimeError con el código)."""
    url, clave = _config()
    if not url or not clave:
        raise SinConfigurar("sin configurar")
    marca = _marca(url, clave)
    if time.monotonic() < _pausa.get(marca, 0.0):
        raise TimeoutError("en pausa")
    queda = (fin if fin is not None else time.monotonic() + TOPE_S) - time.monotonic()
    if queda <= 0:
        _pausa[marca] = time.monotonic() + PAUSA_S
        raise TimeoutError("sin tiempo")
    cuerpo = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": nombre, "arguments": args}}).encode()
    pet = urllib.request.Request(f"{url}/mcp", data=cuerpo, method="POST", headers={
        "content-type": "application/json", "accept": "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18", "authorization": f"Bearer {clave}"})
    try:
        with urllib.request.urlopen(pet, timeout=queda) as r:
            texto = r.read().decode().strip()
    except urllib.error.HTTPError:
        raise  # error HTTP (clave revocada): no es de red y no pausa
    except OSError:
        _pausa[marca] = time.monotonic() + PAUSA_S  # fallo de red o tiempo agotado
        raise
    if not texto.startswith("{"):
        texto = [l for l in texto.splitlines() if l.startswith("data:")][-1][5:]
    res = json.loads(texto).get("result") or {}
    if res.get("isError"):
        raise RuntimeError((res.get("structuredContent") or {}).get("error", "error"))
    return res.get("structuredContent") or {}


def _cwd(ctx=None) -> str:
    """Carpeta de la sesión. En los hooks, ctx.session_cwd(): «os.getcwd() is the gateway's own directory, shared by
    every session; … Use ctx.session_cwd() for the working directory of the session the hook or tool runs for»
    (https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins)."""
    try:
        carpeta = ctx.session_cwd() if ctx is not None and hasattr(ctx, "session_cwd") else ""
        if carpeta:
            return str(carpeta)
    except Exception:
        pass
    try:
        from agent.runtime_cwd import resolve_agent_cwd
        return str(resolve_agent_cwd())
    except Exception:
        return str(Path.cwd())


def _repositorio(cwd: str, fin: float) -> str | None:
    try:
        r = subprocess.run(["git", "remote", "get-url", "origin"], cwd=cwd, capture_output=True, text=True, timeout=max(0.01, min(2.0, fin - time.monotonic())))
        return r.stdout.strip() or None
    except Exception:
        return None


def _texto(mensaje) -> str:
    if isinstance(mensaje, list):
        return "\n".join(p.get("text", "") for p in mensaje if isinstance(p, dict) and p.get("type") == "text")
    return str(mensaje or "")


def _lista(titulo: str, items: list) -> list:
    if not items:
        return []
    return [f"### {titulo}"] + [f"- [{x['type']}] {x['title']} ({x['document_id']}): {' '.join(x['snippet'].split())[:300]}" for x in items]


class Cerebro:
    """Estado por sesión de Hermes: el session_id de Atlas y lo último de la conversación."""

    def __init__(self, ctx=None, sesiones: dict | None = None) -> None:
        self.ctx = ctx
        self.sesiones: dict[str, dict] = sesiones if sesiones is not None else {}

    def _inicio(self, sid: str, fin: float) -> str:
        repo = _repositorio(_cwd(self.ctx), fin)
        destino = herramienta("project_resolve", {"repo_url": repo}, fin) if repo else None
        try:
            s = herramienta("session_start", {"client": "hermes", **({"repo_url": repo} if repo else {})}, fin)
        except RuntimeError as error:
            if str(error) != "FORBIDDEN":
                raise
            # Clave de solo lectura: sin sesión, pero con contexto; se apunta para no reintentarlo en cada turno (I2).
            s = {"session_id": None, "project_id": (destino or {}).get("project_id")}
        self.sesiones[sid] = {"session_id": s["session_id"], "respuesta": "", "recordar": False, "cerrar": False, "actividad": time.time()}
        _anotar(sid, self.sesiones[sid])
        proyecto = (destino or {}).get("project_id") or s.get("project_id")
        salida = ["## Atlas (memoria compartida del equipo)", f"Proyecto: {(destino or {}).get('name') or proyecto or 'ninguno'}."]
        if s["session_id"]:
            salida += [f"session_id de Atlas para episode_save y session_end: {s['session_id']}",
                       f"Busca con document_search antes de decidir. Guarda con episode_save en el momento en que haya {DISPARADORES}."]
        else:
            salida.append("Clave de solo lectura: busca con document_search antes de decidir; con esta clave no se guarda nada.")
        if proyecto:
            c = herramienta("context_get", {"project_id": proyecto}, fin)
            salida += _lista("Fijado", c["pinned"]) + _lista("Estable", c["stable"]) + _lista("Últimos episodios", c["episodes"])
            salida += _lista("Relacionado", c["neighbors"])
        return "\n".join(salida)

    def pre_llm_call(self, session_id="", user_message="", is_first_turn=False, **_):
        fin = time.monotonic() + TOPE_S
        partes = []
        try:
            if session_id not in self.sesiones:
                partes.append(self._inicio(session_id, fin))
            estado = self.sesiones[session_id]
            estado["actividad"] = time.time()
            _anotar(session_id, estado)  # la última actividad: con ella se poda sesiones.json al cargar (B5)
            if estado["recordar"]:
                estado["recordar"] = False
                _anotar(session_id, estado)
                partes.append(f"Se acaba de compactar la conversación: si quedó sin guardar {DISPARADORES}, guárdalo ahora con "
                              f"episode_save (session_id {estado['session_id']}).")
            pedido = _texto(user_message).strip()
            if pedido:
                consulta = _PRIVADO.sub(" ", pedido).strip()
                if consulta and estado["session_id"]:
                    herramienta("trail_add", {"session_id": estado["session_id"], "text": consulta}, fin)
                consulta = consulta[:500]
                r = herramienta("document_search", {"q": consulta, "limit": 3}, fin) if consulta else {"results": []}
                if r["results"]:
                    partes.append("De Atlas (puede servir):\n" + "\n".join(
                        f"- [{x['type']}] {x['title']} ({x['document_id']}, {x['project_name']}): {' '.join(x['snippet'].split())[:240]}" for x in r["results"]))
            self._reintentar_cierres(session_id, fin)
        except Exception:
            pass
        return {"context": "\n\n".join(partes)} if partes else None

    def post_llm_call(self, session_id="", user_message="", assistant_response="", **_):
        estado = self.sesiones.get(session_id)
        if estado is not None:
            estado["respuesta"] = str(assistant_response or "")[:2000]

    def _resumen(self, estado: dict, cabecera: str) -> str:
        """Cabecera y última respuesta del agente (las peticiones ya están en el rastro). Va solo al rastro privado."""
        return "\n\n".join([cabecera] + (["Última respuesta del agente:\n" + estado["respuesta"]] if estado["respuesta"] else []))

    def _al_rastro(self, estado: dict, texto: str) -> None:
        if estado["session_id"] and texto.strip():
            try:
                herramienta("trail_add", {"session_id": estado["session_id"], "text": texto[:4000]})
            except Exception:
                pass

    def subagent_stop(self, parent_session_id="", child_session_id="", child_role="", child_summary="", **_):
        estado = self.sesiones.get(parent_session_id)
        if estado is not None and str(child_summary or "").strip():
            self._al_rastro(estado, f"Resultado del subagente {child_role}:\n{child_summary}")

    def post_compaction(self, session_id="", old_session_id="", **_):
        estado = self.sesiones.get(old_session_id) or self.sesiones.get(session_id)
        if estado is None:
            return
        if old_session_id and old_session_id != session_id and session_id:
            self.sesiones[session_id] = estado
        self._al_rastro(estado, self._resumen(estado, "Hermes compactó la conversación."))
        estado["recordar"] = bool(estado["session_id"])
        for sid in {session_id, old_session_id} - {""}:
            if sid in self.sesiones:
                _anotar(sid, estado)

    def _cerrar(self, sid: str, estado: dict, fin: float | None = None) -> None:
        """session_end. La entrada solo se quita si Atlas responde 2xx, 400, 401, 403 o 404: repetir no cambiaría nada.
        Con otro código (un 5xx de un proxy o de un despliegue), sin red, en pausa o sin clave en ese momento, queda marcada
        para cerrar en un turno siguiente o en register() (B5; revisión B4, I2)."""
        try:
            herramienta("session_end", {"session_id": estado["session_id"], "summary": self._resumen(estado, "Sesión de Hermes cerrada.")}, fin)
        except urllib.error.HTTPError as error:
            if error.code not in (400, 401, 403, 404):
                return self._pendiente(sid, estado)
        except (OSError, SinConfigurar):  # OSError incluye TimeoutError: sin respuesta o en pausa
            return self._pendiente(sid, estado)
        except Exception:
            pass  # 200 con un error de la herramienta (RuntimeError con su código): Atlas respondió
        self.sesiones.pop(sid, None)
        _anotar(sid, None)

    def _pendiente(self, sid: str, estado: dict) -> None:
        estado["cerrar"] = True
        _anotar(sid, estado)

    def _reintentar_cierres(self, actual: str, fin: float) -> None:
        """Cierres pendientes de otras sesiones. Solo se reintentan si quedan RESERVA_S o más del tope del turno; si no,
        esperan al turno siguiente sin llamar a Atlas: no es un fallo de red y no pone la pausa (B5; revisión B4, I2)."""
        for sid, pendiente in list(self.sesiones.items()):
            if not pendiente.get("cerrar") or sid == actual:
                continue
            if fin - time.monotonic() < RESERVA_S:
                return
            self._cerrar(sid, pendiente, fin)

    def on_session_finalize(self, session_id="", **_):
        estado = self.sesiones.get(session_id)
        if estado is None:
            return
        if not estado["session_id"]:
            self.sesiones.pop(session_id, None)
            _anotar(session_id, None)
            return
        self._cerrar(session_id, estado)


def register(ctx) -> None:
    """Hermes la llama al cargar el plugin y en cada recarga (plugins enable|disable): carga el mapa de sesiones del perfil
    y reintenta los cierres pendientes con el tope de un turno (B5)."""
    cerebro = Cerebro(ctx, _cargar_sesiones())
    for nombre in ("pre_llm_call", "post_llm_call", "subagent_stop", "post_compaction", "on_session_finalize"):
        ctx.register_hook(nombre, getattr(cerebro, nombre))
    try:
        cerebro._reintentar_cierres("", time.monotonic() + TOPE_S)
    except Exception:
        pass
