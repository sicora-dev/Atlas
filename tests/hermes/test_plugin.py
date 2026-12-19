"""F21 · Plugin «atlas» de Hermes (antes «cerebro»; B6) contra un cerebro de pega (http.server) que imita /mcp. Solo biblioteca estándar.

Uso: /usr/bin/python3 -m unittest discover -s tests/hermes -p 'test_*.py'
"""
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from unittest import mock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("atlas_plugin", RAIZ / "kit/hermes/atlas/__init__.py")
assert spec is not None and spec.loader is not None
plugin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plugin)

RESPUESTAS = {
    "project_resolve": {"project_id": "atlas", "name": "Atlas", "via": "repositorio"},
    "session_start": {"session_id": "s1", "project_id": "atlas", "save_project_id": "atlas"},
    "context_get": {"project_id": "atlas", "pinned": [], "episodes": [], "neighbors": [], "recent_trail": [],
                    "stable": [{"document_id": "d1", "project_id": "atlas", "type": "guia", "title": "Normas de Atlas", "snippet": "Las normas."}]},
    "trail_add": {"recorded": True},
    "document_search": {"results": [{"document_id": "d1", "project_id": "atlas", "project_name": "Atlas", "type": "guia",
                                     "title": "Normas de Atlas", "snippet": "Las normas.", "match": "palabras"}], "next_cursor": None},
    "episode_save": {"document_id": "e1", "revision_id": "r1", "created": True},
    "session_end": {"document_id": "e2"},
}
LLAMADAS = []
FALLOS = {}  # herramienta → código de error que devuelve el cerebro de pega (p. ej. FORBIDDEN con una clave de lectura)
RETRASO = {"s": 0.0}  # segundos que tarda el cerebro de pega en cada respuesta
ESTADOS = {}  # herramienta → código HTTP con que responde el cerebro de pega, o un proxy delante (B5)
NOMBRES = ("ATLAS_URL", "ATLAS_CLAVE", "MCP_ATLAS_API_KEY", "CEREBRO_URL", "CEREBRO_CLAVE", "MCP_CEREBRO_API_KEY")
NOMBRE_VIEJO = re.compile(r"company[-_ ]?brain|cerebro(?! personal)", re.IGNORECASE)  # el nombre de antes del producto
RETRASO_CLAVE = {}  # "Bearer <clave>" → segundos que tarda con esa clave (B5)


class Pega(BaseHTTPRequestHandler):
    def do_POST(self):
        cuerpo = json.loads(self.rfile.read(int(self.headers["content-length"])))
        nombre = cuerpo["params"]["name"]
        LLAMADAS.append((nombre, cuerpo["params"]["arguments"], self.headers["authorization"]))
        if self.headers["authorization"] == "Bearer cb_" + "R" * 43:  # clave revocada: 401
            self.send_response(401)
            self.send_header("content-length", "0")
            self.end_headers()
            return
        if nombre in ESTADOS:
            self.send_response(ESTADOS[nombre])
            self.send_header("content-length", "0")
            self.end_headers()
            return
        time.sleep(RETRASO_CLAVE.get(self.headers["authorization"], RETRASO["s"]))
        if nombre in FALLOS:
            resultado = {"content": [], "isError": True, "structuredContent": {"error": FALLOS[nombre]}}
        else:
            resultado = {"content": [], "structuredContent": RESPUESTAS[nombre]}
        datos = json.dumps({"jsonrpc": "2.0", "id": 1, "result": resultado})
        salida = f"event: message\ndata: {datos}\n\n".encode()
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("content-length", str(len(salida)))
        try:
            self.end_headers()
            self.wfile.write(salida)
        except (BrokenPipeError, ConnectionResetError):
            pass  # el plugin ya dejó de esperar (tiempo agotado)

    def log_message(self, format, *args):
        pass


class PluginHermes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = ThreadingHTTPServer(("127.0.0.1", 0), Pega)  # puerto libre que elige el sistema (B4)
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def setUp(self):
        LLAMADAS.clear()
        FALLOS.clear()
        ESTADOS.clear()
        RETRASO_CLAVE.clear()
        RETRASO["s"] = 0.0
        plugin._pausa.clear()
        self.antes = (os.getcwd(), dict(os.environ))
        self.casa = tempfile.mkdtemp()
        self.repo = tempfile.mkdtemp()
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        subprocess.run(["git", "remote", "add", "origin", "git@github.com:alba/atlas.git"], cwd=self.repo, check=True)
        os.chdir(self.repo)
        for nombre in NOMBRES:  # ninguna de las del entorno de quien lanza las pruebas (B6)
            os.environ.pop(nombre, None)
        os.environ.update(HERMES_HOME=self.casa, ATLAS_URL=f"http://127.0.0.1:{self.servidor.server_address[1]}", ATLAS_CLAVE="cb_" + "A" * 43)
        # Fuera de Hermes: sin los módulos de Hermes, el plugin lee el entorno y HERMES_HOME (con el python de Hermes
        # también se importarían los suyos de verdad, que leen el perfil de quien lanza las pruebas).
        self.sin_hermes = mock.patch.dict(sys.modules, {"agent": None, "agent.secret_scope": None, "agent.runtime_cwd": None, "hermes_constants": None})
        self.sin_hermes.start()
        # Hermes da la carpeta de la sesión con ctx.session_cwd(); aquí, el repositorio de prueba.
        repo = self.repo

        class CtxDeSesion:
            def session_cwd(self):
                return repo

        self.cerebro = plugin.Cerebro(CtxDeSesion())

    def tearDown(self):
        self.sin_hermes.stop()
        os.chdir(self.antes[0])
        os.environ.clear()
        os.environ.update(self.antes[1])

    def test_registra_los_cinco_hooks(self):
        vistos = []

        class Ctx:
            def register_hook(self, nombre, fn):
                vistos.append(nombre)

        plugin.register(Ctx())
        self.assertEqual(vistos, ["pre_llm_call", "post_llm_call", "subagent_stop", "post_compaction", "on_session_finalize"])

    def test_primer_turno_trae_contexto_y_abre_sesion_y_los_siguientes_no(self):
        r = self.cerebro.pre_llm_call(session_id="h1", user_message="Normas <private>pin 1</private>", is_first_turn=True)
        self.assertIn("Normas de Atlas", r["context"])
        self.assertIn("session_id de Atlas para episode_save y session_end: s1", r["context"])
        self.assertEqual([n for n, _, _ in LLAMADAS], ["project_resolve", "session_start", "context_get", "trail_add", "document_search"])
        self.assertEqual(LLAMADAS[1][1], {"client": "hermes", "repo_url": "git@github.com:alba/atlas.git"})
        self.assertEqual(LLAMADAS[3][1], {"session_id": "s1", "text": "Normas"})
        self.assertEqual(LLAMADAS[0][2], "Bearer cb_" + "A" * 43)
        LLAMADAS.clear()
        self.cerebro.pre_llm_call(session_id="h1", user_message="otra cosa")
        self.assertEqual([n for n, _, _ in LLAMADAS], ["trail_add", "document_search"])

    def test_compactar_subagente_y_cierre_van_al_rastro_privado_y_nunca_a_un_episodio(self):
        self.cerebro.pre_llm_call(session_id="h1", user_message="Arregla el despliegue")
        self.cerebro.post_llm_call(session_id="h1", user_message="Arregla el despliegue", assistant_response="Hecho: caché vaciada.")
        LLAMADAS.clear()
        self.cerebro.post_compaction(session_id="h2", old_session_id="h1")
        self.cerebro.subagent_stop(parent_session_id="h2", child_session_id="c1", child_role="leaf", child_summary="El fallo era la caché.")
        self.cerebro.on_session_finalize(session_id="h2")
        self.assertEqual([n for n, _, _ in LLAMADAS], ["trail_add", "trail_add", "session_end"])
        self.assertEqual(LLAMADAS[0][1], {"session_id": "s1", "text": "Hermes compactó la conversación.\n\nÚltima respuesta del agente:\nHecho: caché vaciada."})
        self.assertEqual(LLAMADAS[1][1], {"session_id": "s1", "text": "Resultado del subagente leaf:\nEl fallo era la caché."})
        self.assertNotIn("Arregla el despliegue", json.dumps([a for _, a, _ in LLAMADAS], ensure_ascii=False))
        self.assertIn("Hecho: caché vaciada.", LLAMADAS[2][1]["summary"])
        self.assertNotIn("h2", self.cerebro.sesiones)

    def test_tras_compactar_el_turno_siguiente_recuerda_guardar_una_vez(self):
        self.cerebro.pre_llm_call(session_id="h1", user_message="hola")
        self.cerebro.post_compaction(session_id="h2", old_session_id="h1")
        r = self.cerebro.pre_llm_call(session_id="h2", user_message="sigue")
        self.assertIn("Se acaba de compactar la conversación", str(r))
        self.assertIn("episode_save (session_id s1)", str(r))
        self.assertNotIn("Se acaba de compactar", str(self.cerebro.pre_llm_call(session_id="h2", user_message="y ahora")))

    def test_clave_de_lectura_trae_contexto_en_cada_turno_sin_reintentar_la_sesion(self):
        FALLOS["session_start"] = "FORBIDDEN"
        r1 = self.cerebro.pre_llm_call(session_id="h1", user_message="normas", is_first_turn=True)
        r2 = self.cerebro.pre_llm_call(session_id="h1", user_message="normas otra vez")
        self.assertIn("Normas de Atlas", str(r1))
        self.assertIn("Clave de solo lectura", str(r1))
        self.assertIn("Normas de Atlas", str(r2))
        self.assertEqual([n for n, _, _ in LLAMADAS], ["project_resolve", "session_start", "context_get", "document_search", "document_search"])
        LLAMADAS.clear()
        self.cerebro.post_compaction(session_id="h1")
        self.cerebro.on_session_finalize(session_id="h1")
        self.assertEqual(LLAMADAS, [])

    def test_tras_un_tiempo_agotado_no_vuelve_a_llamar_al_cerebro_en_60_s(self):
        RETRASO["s"] = 2.5
        marca = plugin._marca(os.environ["ATLAS_URL"], os.environ["ATLAS_CLAVE"])
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="h1", user_message="normas", is_first_turn=True))
        self.assertEqual([n for n, _, _ in LLAMADAS], ["project_resolve"])
        self.assertTrue(50 < plugin._pausa[marca] - time.monotonic() <= 60)
        inicio = time.monotonic()
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="h1", user_message="otra vez"))
        self.assertLess(time.monotonic() - inicio, 0.5)
        self.assertEqual(len(LLAMADAS), 1)
        RETRASO["s"] = 0.0
        plugin._pausa[marca] = time.monotonic() - 1  # la pausa ya venció
        self.assertIn("Normas de Atlas", str(self.cerebro.pre_llm_call(session_id="h1", user_message="normas")))

    def test_un_error_http_como_una_clave_revocada_no_pausa(self):
        os.environ["ATLAS_CLAVE"] = "cb_" + "R" * 43
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="h1", user_message="normas", is_first_turn=True))
        self.assertEqual([n for n, _, _ in LLAMADAS], ["project_resolve"])
        self.assertEqual(plugin._pausa, {})

    def test_la_pausa_va_por_cerebro_y_clave_el_perfil_a_caido_no_deja_sin_contexto_al_b(self):
        clave_a, clave_b = "cb_" + "D" * 43, "cb_" + "E" * 43
        os.environ.update(ATLAS_URL="http://127.0.0.1:9", ATLAS_CLAVE=clave_a)  # perfil A: su cerebro no responde
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="a1", user_message="normas", is_first_turn=True))
        self.assertEqual(list(plugin._pausa), [plugin._marca("http://127.0.0.1:9", clave_a)])
        self.assertNotIn(clave_a, repr(plugin._pausa))
        os.environ.update(ATLAS_URL=f"http://127.0.0.1:{self.servidor.server_address[1]}", ATLAS_CLAVE=clave_b)  # perfil B
        r = plugin.Cerebro(self.cerebro.ctx).pre_llm_call(session_id="b1", user_message="normas", is_first_turn=True)
        self.assertIn("Normas de Atlas", str(r))
        self.assertEqual({a for _, _, a in LLAMADAS}, {"Bearer " + clave_b})

    def test_una_recarga_a_mitad_no_pierde_el_cierre_y_el_archivo_no_guarda_la_clave(self):
        hooks = {}
        repo = self.repo

        class Ctx:
            def session_cwd(self):
                return repo

            def register_hook(self, nombre, fn):
                hooks[nombre] = fn

        plugin.register(Ctx())
        hooks["pre_llm_call"](session_id="h1", user_message="hola", is_first_turn=True)
        archivo = Path(self.casa, "atlas", "sesiones.json")
        self.assertEqual(oct(archivo.stat().st_mode & 0o777), "0o600")
        guardado = json.loads(archivo.read_text())
        self.assertLess(abs(guardado["h1"].pop("actividad") - time.time()), 5)
        self.assertEqual(guardado, {"h1": {"session_id": "s1", "recordar": False, "cerrar": False}})
        self.assertNotIn("cb_", archivo.read_text())
        plugin.register(Ctx())  # recarga (plugins enable|disable en el gateway): otra instancia, mismo perfil
        LLAMADAS.clear()
        hooks["pre_llm_call"](session_id="h1", user_message="sigue")
        hooks["on_session_finalize"](session_id="h1")
        self.assertEqual([(n, a.get("session_id")) for n, a, _ in LLAMADAS], [("trail_add", "s1"), ("document_search", None), ("session_end", "s1")])
        self.assertEqual(json.loads(archivo.read_text()), {})

    def test_si_session_end_no_responde_la_entrada_sigue_y_se_cierra_en_un_turno_siguiente(self):
        self.cerebro.pre_llm_call(session_id="h1", user_message="hola", is_first_turn=True)
        url = os.environ["ATLAS_URL"]
        os.environ["ATLAS_URL"] = "http://127.0.0.1:9"  # el cerebro no responde al cerrar
        self.cerebro.on_session_finalize(session_id="h1")
        archivo = Path(self.casa, "atlas", "sesiones.json")
        self.assertEqual({k: v for k, v in json.loads(archivo.read_text())["h1"].items() if k != "actividad"}, {"session_id": "s1", "recordar": False, "cerrar": True})
        os.environ["ATLAS_URL"] = url
        LLAMADAS.clear()
        nuevo = plugin.Cerebro(self.cerebro.ctx, plugin._cargar_sesiones())  # incluso tras una recarga
        nuevo.pre_llm_call(session_id="h2", user_message="otra cosa", is_first_turn=True)
        self.assertEqual([a.get("session_id") for n, a, _ in LLAMADAS if n == "session_end"], ["s1"])
        self.assertEqual(list(json.loads(archivo.read_text())), ["h2"])

    def test_con_un_cerebro_lento_el_turno_no_espera_mas_de_2_s_en_total(self):
        RETRASO["s"] = 1.2
        inicio = time.monotonic()
        self.cerebro.pre_llm_call(session_id="h1", user_message="normas", is_first_turn=True)
        self.assertLess(time.monotonic() - inicio, 2.6)

    def test_sin_cerebro_o_sin_clave_el_turno_sigue_sin_errores(self):
        os.environ["ATLAS_URL"] = "http://127.0.0.1:9"
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="h1", user_message="hola"))
        del os.environ["ATLAS_CLAVE"]
        os.environ["ATLAS_URL"] = f"http://127.0.0.1:{self.servidor.server_address[1]}"
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="h1", user_message="hola"))
        self.assertEqual(LLAMADAS, [])

    def test_lee_la_clave_de_hermes_en_su_env_si_no_esta_en_el_entorno(self):
        url = os.environ.pop("ATLAS_URL")
        del os.environ["ATLAS_CLAVE"]
        Path(self.casa, ".env").write_text(f"ATLAS_URL={url}\nMCP_ATLAS_API_KEY=cb_{'B' * 43}\n")
        self.assertEqual(plugin._config(), (url, "cb_" + "B" * 43))

    def test_en_un_gateway_con_varios_perfiles_lee_el_perfil_de_la_sesion_y_no_el_entorno_del_proceso(self):
        perfil = tempfile.mkdtemp()
        Path(perfil, ".env").write_text(f"MCP_ATLAS_API_KEY=cb_{'C' * 43}\n")
        os.environ.update(ATLAS_URL="http://127.0.0.1:9", ATLAS_CLAVE="cb_" + "Z" * 43)  # del proceso: no valen
        secretos = types.ModuleType("agent.secret_scope")
        secretos.get_secret = lambda nombre, default=None: {"ATLAS_URL": "https://cerebro.ejemplo.es"}.get(nombre, default)
        constantes = types.ModuleType("hermes_constants")
        constantes.get_hermes_home = lambda: Path(perfil)
        with mock.patch.dict(sys.modules, {"agent": types.ModuleType("agent"), "agent.secret_scope": secretos, "hermes_constants": constantes}):
            self.assertEqual(plugin._config(), ("https://cerebro.ejemplo.es", "cb_" + "C" * 43))

    # B5 (revisión B4, m1): con la MISMA dirección, la pausa de una clave no para a la otra (mata H03).
    def test_la_pausa_con_la_misma_direccion_va_por_clave(self):
        clave_a, clave_b = "cb_" + "F" * 43, "cb_" + "G" * 43
        RETRASO_CLAVE["Bearer " + clave_a] = 2.5  # con la clave A, el cerebro no contesta a tiempo
        os.environ["ATLAS_CLAVE"] = clave_a
        self.assertIsNone(self.cerebro.pre_llm_call(session_id="a1", user_message="normas", is_first_turn=True))
        self.assertEqual(list(plugin._pausa), [plugin._marca(os.environ["ATLAS_URL"], clave_a)])
        os.environ["ATLAS_CLAVE"] = clave_b  # misma dirección, otra clave
        r = plugin.Cerebro(self.cerebro.ctx).pre_llm_call(session_id="b1", user_message="normas", is_first_turn=True)
        self.assertIn("Normas de Atlas", str(r))

    # B5 (revisión B4, I2): la entrada solo se quita con 2xx, 400, 401, 403 o 404.
    def test_con_un_5xx_en_session_end_la_entrada_sigue_y_se_cierra_en_un_turno_siguiente(self):
        archivo = Path(self.casa, "atlas", "sesiones.json")
        for codigo in (500, 502, 503, 504):
            ESTADOS["session_end"] = codigo  # también los reintentos de las anteriores reciben este 5xx
            self.cerebro.pre_llm_call(session_id=f"h{codigo}", user_message="hola", is_first_turn=True)
            self.cerebro.on_session_finalize(session_id=f"h{codigo}")
            self.assertTrue(json.loads(archivo.read_text())[f"h{codigo}"]["cerrar"])
        self.assertEqual(plugin._pausa, {})  # un 5xx no es un fallo de red: no pausa
        LLAMADAS.clear()
        self.cerebro.pre_llm_call(session_id="h2", user_message="otra cosa", is_first_turn=True)
        self.assertEqual(sorted(json.loads(archivo.read_text())), ["h2", "h500", "h502", "h503", "h504"])
        ESTADOS.clear()
        LLAMADAS.clear()
        self.cerebro.pre_llm_call(session_id="h2", user_message="y ahora")
        self.assertEqual([n for n, _, _ in LLAMADAS].count("session_end"), 4)
        self.assertEqual(list(json.loads(archivo.read_text())), ["h2"])

    def test_con_400_401_403_o_404_en_session_end_la_entrada_se_quita(self):
        archivo = Path(self.casa, "atlas", "sesiones.json")
        for codigo in (400, 401, 403, 404):
            self.cerebro.pre_llm_call(session_id=f"h{codigo}", user_message="hola", is_first_turn=True)
            ESTADOS["session_end"] = codigo
            self.cerebro.on_session_finalize(session_id=f"h{codigo}")
            ESTADOS.clear()
            self.assertNotIn(f"h{codigo}", json.loads(archivo.read_text()))
        self.assertEqual((json.loads(archivo.read_text()), plugin._pausa), ({}, {}))

    def test_sin_clave_al_cerrar_la_entrada_sigue_y_se_cierra_cuando_vuelve(self):
        self.cerebro.pre_llm_call(session_id="h1", user_message="hola", is_first_turn=True)
        clave = os.environ.pop("ATLAS_CLAVE")  # el .env a medio cambiar
        self.cerebro.on_session_finalize(session_id="h1")
        archivo = Path(self.casa, "atlas", "sesiones.json")
        self.assertTrue(json.loads(archivo.read_text())["h1"]["cerrar"])
        os.environ["ATLAS_CLAVE"] = clave
        LLAMADAS.clear()
        self.cerebro.pre_llm_call(session_id="h2", user_message="otra cosa", is_first_turn=True)
        self.assertEqual([a.get("session_id") for n, a, _ in LLAMADAS if n == "session_end"], ["s1"])
        self.assertEqual(list(json.loads(archivo.read_text())), ["h2"])

    def test_sin_tiempo_en_el_turno_el_cierre_espera_al_siguiente_sin_pausa(self):
        self.cerebro.pre_llm_call(session_id="h1", user_message="hola", is_first_turn=True)
        ESTADOS["session_end"] = 503
        self.cerebro.on_session_finalize(session_id="h1")
        ESTADOS.clear()
        LLAMADAS.clear()
        self.cerebro._reintentar_cierres("h2", time.monotonic() + 0.1)  # quedan 0,1 s del tope: menos de la reserva
        archivo = Path(self.casa, "atlas", "sesiones.json")
        self.assertEqual((LLAMADAS, plugin._pausa, json.loads(archivo.read_text())["h1"]["cerrar"]), ([], {}, True))
        self.cerebro._reintentar_cierres("h2", time.monotonic() + 2)
        self.assertEqual([n for n, _, _ in LLAMADAS], ["session_end"])
        self.assertNotIn("h1", json.loads(archivo.read_text()))

    def test_register_reintenta_los_cierres_pendientes(self):
        archivo = Path(self.casa, "atlas", "sesiones.json")
        archivo.parent.mkdir(parents=True)
        archivo.write_text(json.dumps({"h1": {"session_id": "s1", "recordar": False, "cerrar": True, "actividad": time.time() - 60}}))

        class Ctx:
            def register_hook(self, nombre, fn):
                pass

        plugin.register(Ctx())
        self.assertEqual([(n, a.get("session_id")) for n, a, _ in LLAMADAS], [("session_end", "s1")])
        self.assertEqual(json.loads(archivo.read_text()), {})

    # B5 (revisión B4, m4): sesiones.json no crece sin fin.
    def test_al_cargar_se_quitan_las_de_mas_de_4_horas_y_quedan_como_mucho_100(self):
        archivo = Path(self.casa, "atlas", "sesiones.json")
        archivo.parent.mkdir(parents=True)
        ahora = time.time()
        entrada = {"session_id": "s0", "recordar": False, "cerrar": False}
        archivo.write_text(json.dumps({"viva": {**entrada, "actividad": ahora - 3 * 3600}, "vieja": {**entrada, "actividad": ahora - 4 * 3600 - 60},
                                       "vieja_por_cerrar": {**entrada, "cerrar": True, "actividad": ahora - 5 * 3600}, "sin_hora": entrada}))
        self.assertEqual(list(plugin._cargar_sesiones()), ["viva"])
        nuevo = plugin.Cerebro(self.cerebro.ctx, plugin._cargar_sesiones())
        nuevo.pre_llm_call(session_id="viva", user_message="sigue")  # cada turno apunta su hora
        self.assertLess(abs(json.loads(archivo.read_text())["viva"]["actividad"] - time.time()), 5)
        archivo.write_text(json.dumps({f"h{i:03d}": {**entrada, "actividad": ahora - i} for i in range(105)}))
        self.assertEqual(sorted(plugin._cargar_sesiones()), [f"h{i:03d}" for i in range(100)])
        self.cerebro.pre_llm_call(session_id="nueva", user_message="hola", is_first_turn=True)  # al guardar también poda
        guardado = json.loads(archivo.read_text())
        self.assertEqual((len(guardado), "h098" in guardado, "h099" in guardado), (100, True, False))
        self.assertLess(abs(guardado["nueva"]["actividad"] - time.time()), 5)


    # B6: el producto se llama Atlas. Variables nuevas y de antes, textos del turno y sesiones guardadas con el nombre de antes.
    def test_b6_atlas_url_y_clave_mandan_y_sin_ellas_valen_los_nombres_de_antes(self):
        url = os.environ.pop("ATLAS_URL")
        del os.environ["ATLAS_CLAVE"]
        os.environ.update(CEREBRO_URL=url, CEREBRO_CLAVE="cb_" + "V" * 43)
        self.assertEqual(plugin._config(), (url, "cb_" + "V" * 43))  # solo las de antes
        self.assertIn("Normas de Atlas", self.cerebro.pre_llm_call(session_id="v1", user_message="normas", is_first_turn=True)["context"])
        os.environ.update(ATLAS_URL="http://127.0.0.1:9", ATLAS_CLAVE="cb_" + "N" * 43)
        self.assertEqual(plugin._config(), ("http://127.0.0.1:9", "cb_" + "N" * 43))  # con las dos, mandan las nuevas
        for nombre in NOMBRES:
            os.environ.pop(nombre, None)
        Path(self.casa, ".env").write_text(f"ATLAS_URL={url}\nMCP_CEREBRO_API_KEY=cb_{'O' * 43}\nMCP_ATLAS_API_KEY=cb_{'A' * 43}\n")
        self.assertEqual(plugin._config(), (url, "cb_" + "A" * 43))  # la de `hermes mcp add atlas` manda
        Path(self.casa, ".env").write_text(f"CEREBRO_URL={url}\nMCP_CEREBRO_API_KEY=cb_{'O' * 43}\n")
        self.assertEqual(plugin._config(), (url, "cb_" + "O" * 43))  # sin otra, vale la de `hermes mcp add cerebro`

    def test_b6_lo_que_anade_al_turno_y_su_manifiesto_nombran_atlas(self):
        primero = self.cerebro.pre_llm_call(session_id="h1", user_message="normas", is_first_turn=True)["context"]
        self.cerebro.post_compaction(session_id="h1")
        despues = self.cerebro.pre_llm_call(session_id="h1", user_message="normas")["context"]
        manifiesto = (RAIZ / "kit/hermes/atlas/plugin.yaml").read_text()
        self.assertTrue(primero.startswith("## Atlas (memoria compartida del equipo)\nProyecto: Atlas.\nsession_id de Atlas para episode_save y session_end: s1\n"))
        self.assertIn("\n\nDe Atlas (puede servir):\n- [guia] Normas de Atlas", primero)
        self.assertTrue(despues.startswith("Se acaba de compactar la conversación:"))
        self.assertTrue(manifiesto.startswith("name: atlas\n"))
        self.assertEqual([t for t in (primero, despues, manifiesto) if NOMBRE_VIEJO.search(t)], [])

    def test_b6_las_sesiones_guardadas_con_el_nombre_de_antes_pasan_a_atlas_la_primera_vez_que_carga(self):
        viejo, nuevo = Path(self.casa, "cerebro", "sesiones.json"), Path(self.casa, "atlas", "sesiones.json")
        viejo.parent.mkdir(mode=0o700)
        viejo.write_text(json.dumps({"h1": {"session_id": "s1", "recordar": False, "cerrar": True, "actividad": time.time()}}))
        os.chmod(viejo, 0o600)
        self.assertEqual(list(plugin._cargar_sesiones()), ["h1"])
        self.assertEqual([viejo.exists(), json.loads(nuevo.read_text())["h1"]["session_id"], nuevo.stat().st_mode & 0o777], [False, "s1", 0o600])
        # Si ya hay un archivo de Atlas, manda el de Atlas y el de antes no se toca.
        viejo.write_text(json.dumps({"h9": {"session_id": "s9", "recordar": False, "cerrar": False, "actividad": time.time()}}))
        self.assertEqual([list(plugin._cargar_sesiones()), viejo.exists()], [["h1"], True])


if __name__ == "__main__":
    unittest.main()
