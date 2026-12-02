"use client";

import { FilePlus, List, Settings, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, createNote, listNotes, type NoteEntry } from "./api";
import { ArbolNotas } from "./components/ArbolNotas";
import { AvisoFlotante, type Aviso } from "./components/AvisoFlotante";
import { AjustesApp } from "./components/AjustesApp";
import { Boton } from "./components/Boton";
import { Campo } from "./components/Campo";
import { Dialogo } from "./components/Dialogo";
import { EncabezadoVista } from "./components/EncabezadoVista";
import { EstadoVacio } from "./components/EstadoVacio";
import { Marca } from "./components/Marca";
import { NotaVista } from "./components/NotaVista";
import { PanelMemoria } from "./components/PanelMemoria";
import { PLANTILLA_CONTEXTO, rutaContexto } from "./contexto";
import { buildTree, noteTitle, toNotePath } from "./tree";

type Lista = { fase: "cargando" } | { fase: "error"; mensaje: string } | { fase: "lista"; notas: NoteEntry[] };

const PARAMETRO = "nota";
const ANCHO_PANEL_ABIERTO = 1440;

function leerNotaDeLaUrl(): string | null {
  return new URLSearchParams(window.location.search).get(PARAMETRO);
}

function escribirNotaEnLaUrl(path: string | null) {
  const url = new URL(window.location.href);
  if (path) url.searchParams.set(PARAMETRO, path);
  else url.searchParams.delete(PARAMETRO);
  window.history.replaceState(null, "", url);
}

export function Libreta() {
  const [lista, setLista] = useState<Lista>({ fase: "cargando" });
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [listaMovilAbierta, setListaMovilAbierta] = useState(false);
  const [ajustesAbiertos, setAjustesAbiertos] = useState(false);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [errorCrear, setErrorCrear] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [memoriaDe, setMemoriaDe] = useState<string | null>(null);
  const [anfitrionPanel, setAnfitrionPanel] = useState<HTMLDivElement | null>(null);

  const recargarLista = useCallback(async () => {
    try {
      setLista({ fase: "lista", notas: await listNotes() });
    } catch (error) {
      setLista({
        fase: "error",
        mensaje: error instanceof ApiError ? error.message : "No pude cargar tus notas. Vuelve a intentarlo.",
      });
    }
  }, []);

  useEffect(() => {
    setSeleccionada(leerNotaDeLaUrl());
    setPanelAbierto(window.matchMedia(`(min-width: ${ANCHO_PANEL_ABIERTO}px)`).matches);
    void recargarLista();
  }, [recargarLista]);

  const elegir = useCallback((path: string | null) => {
    setSeleccionada(path);
    escribirNotaEnLaUrl(path);
    setListaMovilAbierta(false);
  }, []);

  const arbol = useMemo(() => (lista.fase === "lista" ? buildTree(lista.notas.map((n) => n.path)) : []), [lista]);
  const hayNotas = lista.fase === "lista" && lista.notas.length > 0;

  function abrirCrear() {
    setNombre("");
    setErrorCrear(null);
    setCreando(true);
  }

  async function confirmarCrear() {
    if (nombre.trim() === "") {
      setErrorCrear("Escribe un nombre para la nota.");
      return;
    }
    const path = toNotePath(nombre);
    setTrabajando(true);
    setErrorCrear(null);
    try {
      await createNote(path);
      setCreando(false);
      setAviso({ texto: `Creaste «${noteTitle(path)}».`, tipo: "listo" });
      await recargarLista();
      elegir(path);
    } catch (error) {
      setErrorCrear(error instanceof ApiError ? error.message : "No pude crear la nota. Vuelve a intentarlo.");
    } finally {
      setTrabajando(false);
    }
  }

  async function crearContexto(carpeta: string) {
    const path = rutaContexto(carpeta);
    try {
      await createNote(path, PLANTILLA_CONTEXTO);
      setAviso({ texto: `Creaste el contexto de «${carpeta}».`, tipo: "listo" });
      await recargarLista();
      elegir(path);
    } catch (error) {
      setAviso({
        texto: error instanceof ApiError ? error.message : "No pude crear el contexto de la carpeta. Vuelve a intentarlo.",
        tipo: "error",
      });
    }
  }

  const cerrarAviso = useCallback(() => setAviso(null), []);

  return (
    <div className="app">
      <a href="#contenido" className="saltar">
        Saltar al contenido
      </a>

      <aside className="barra" aria-label="Barra lateral">
        <div className="barra-bloque">
          <div className="barra-marca">
            <Marca tamano={20} />
            <span className="barra-marca-nombre">Maca Libreta</span>
          </div>
          <Boton
            claseExtra="barra-crear"
            ancho
            aria-label="Crear una nota"
            icono={<FilePlus size={15} strokeWidth={1.75} aria-hidden="true" />}
            onClick={abrirCrear}
          >
            <span className="boton-texto-visible">Crear una nota</span>
          </Boton>
          <Boton
            claseExtra="barra-abrir"
            soloIcono
            variante="texto"
            etiqueta={listaMovilAbierta ? "Cerrar la lista de notas" : "Abrir la lista de notas"}
            aria-expanded={listaMovilAbierta}
            icono={
              listaMovilAbierta ? (
                <X size={17} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <List size={17} strokeWidth={1.75} aria-hidden="true" />
              )
            }
            onClick={() => setListaMovilAbierta((abierta) => !abierta)}
          />
        </div>

        <div className="barra-lista" data-abierta={listaMovilAbierta}>
          <p className="etiqueta-grupo">Notas</p>
          {lista.fase === "cargando" ? (
            <div aria-hidden="true" data-testid="lista-cargando">
              <div className="esqueleto" />
              <div className="esqueleto" />
              <div className="esqueleto" />
            </div>
          ) : null}
          {lista.fase === "error" ? (
            <div>
              <p className="barra-aviso barra-aviso-error" role="alert">
                {lista.mensaje}
              </p>
              <div className="barra-bloque">
                <Boton variante="texto" onClick={() => void recargarLista()}>
                  Reintentar
                </Boton>
              </div>
            </div>
          ) : null}
          {lista.fase === "lista" && !hayNotas ? <p className="barra-aviso">Todavía no tienes notas.</p> : null}
          {hayNotas ? (
            <ArbolNotas
              nodos={arbol}
              seleccionada={seleccionada}
              alElegir={elegir}
              alCrearContexto={(carpeta) => void crearContexto(carpeta)}
              alVerMemoria={setMemoriaDe}
            />
          ) : null}
        </div>

        <div className="barra-pie">
          <Boton
            claseExtra="barra-ajustes"
            variante="texto"
            ancho
            aria-label="Ajustes de la app"
            icono={<Settings size={15} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setAjustesAbiertos(true)}
          >
            <span className="boton-texto-visible">Ajustes</span>
          </Boton>
        </div>
      </aside>

      <div className="central">
        <main id="contenido" className="vista" tabIndex={-1}>
          {seleccionada ? (
            <NotaVista
              key={seleccionada}
              path={seleccionada}
              alAvisar={setAviso}
              alRenombrar={(nuevo) => {
                void recargarLista();
                elegir(nuevo);
              }}
              alBorrar={() => {
                void recargarLista();
                elegir(null);
              }}
              alAlternarPanel={() => setPanelAbierto((abierto) => !abierto)}
              alAbrirPanel={() => setPanelAbierto(true)}
              alVerMemoria={setMemoriaDe}
              panelAbierto={panelAbierto}
              anfitrionPanel={anfitrionPanel}
            />
          ) : (
            <>
              <EncabezadoVista
                titulo="Tus notas"
                apoyo="Escribe, y pídele a la IA que piense contigo."
              />
              {lista.fase === "cargando" ? <div className="bloque-carga" aria-hidden="true" /> : null}
              {lista.fase === "error" ? (
                <EstadoVacio titulo="No pude cargar tus notas" texto={lista.mensaje} />
              ) : null}
              {lista.fase === "lista" && !hayNotas ? (
                <EstadoVacio
                  titulo="Todavía no tienes notas"
                  texto="Crea la primera y empieza a escribir. Se guarda sola."
                  accion={
                    <Boton variante="principal" icono={<FilePlus size={15} strokeWidth={1.75} aria-hidden="true" />} onClick={abrirCrear}>
                      Crear una nota
                    </Boton>
                  }
                />
              ) : null}
              {hayNotas ? (
                <EstadoVacio
                  titulo="Elige una nota"
                  texto="Abre una nota de la lista o crea una nueva para seguir escribiendo."
                />
              ) : null}
            </>
          )}
        </main>
      </div>

      <aside id="panel-comentarios" className="panel" data-abierto={panelAbierto} aria-label="Comentarios">
        <div className="panel-cabecera">
          <h2 className="panel-titulo">Comentarios</h2>
          <Boton
            variante="texto"
            soloIcono
            etiqueta="Cerrar el panel de comentarios"
            icono={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setPanelAbierto(false)}
          />
        </div>
        <div ref={setAnfitrionPanel} className="panel-anfitrion">
          {seleccionada ? null : (
            <div className="panel-cuerpo">
              <EstadoVacio
                titulo="Aún no hay comentarios"
                texto="Abre una nota y pide la opinión de la IA sobre un pasaje: su hilo aparecerá aquí."
              />
            </div>
          )}
        </div>
      </aside>

      <Dialogo
        abierto={creando}
        titulo="Crear una nota"
        descripcion="Usa / para meterla en una carpeta. Ejemplo: ideas/pendientes."
        alCerrar={() => setCreando(false)}
        alEnviar={() => void confirmarCrear()}
        acciones={
          <>
            <Boton variante="texto" onClick={() => setCreando(false)}>
              Cancelar
            </Boton>
            <Boton variante="principal" type="submit" cargando={trabajando}>
              Crear la nota
            </Boton>
          </>
        }
      >
        <Campo
          etiqueta="Nombre de la nota"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          placeholder="ideas/pendientes"
          error={errorCrear}
          autoFocus
          autoComplete="off"
        />
      </Dialogo>

      <PanelMemoria abierto={memoriaDe !== null} carpeta={memoriaDe ?? ""} alCerrar={() => setMemoriaDe(null)} alAvisar={setAviso} />

      <AjustesApp abierto={ajustesAbiertos} alCerrar={() => setAjustesAbiertos(false)} alAvisar={setAviso} />

      <AvisoFlotante aviso={aviso} alCerrar={cerrarAviso} />
    </div>
  );
}
