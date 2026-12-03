"use client";

import { useEffect, useId, useState } from "react";
import { effortFromBudget, modelKey } from "../../../core/generation";
import type { AppConfig, GenerationParams, ModelRef, ProviderConfig, ThinkingStyle } from "../../../core/schemas";
import { ApiError, getConfig, putConfig } from "../api";
import { NIVELES_CLAUDE, proveedorClaudeCode, proveedorElegible, type EsfuerzoClaude } from "../claude-code";
import { esfuerzoDe, parametrosDe, type Esfuerzo, type ErroresAjustes } from "../esfuerzo";
import { camposMemoriaDe, type CamposMemoria, memoriaDesdeCampos } from "../memoria-ajustes";
import { camposProactividadDe, type CamposProactividad, EVENTO_CONFIG, proactividadDesdeCampos } from "../proactividad";
import { cargarCatalogo, estiloSugerido, type Catalogo } from "../modelos";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import { CampoModelo } from "./CampoModelo";
import { Dialogo } from "./Dialogo";
import { Pestanas } from "./Pestanas";
import { SeccionProactiva } from "./SeccionProactiva";

type Seccion = "modelo" | "memoria" | "proactiva" | "avanzado";

const SECCIONES = [
  { valor: "modelo", etiqueta: "Modelo" },
  { valor: "avanzado", etiqueta: "Avanzado" },
  { valor: "memoria", etiqueta: "Memoria" },
  { valor: "proactiva", etiqueta: "Maca proactiva" },
] as const;

const NIVELES: readonly { valor: Esfuerzo; etiqueta: string }[] = [
  { valor: "apagado", etiqueta: "Apagado" },
  { valor: "bajo", etiqueta: "Bajo" },
  { valor: "medio", etiqueta: "Medio" },
  { valor: "alto", etiqueta: "Alto" },
  { valor: "personalizado", etiqueta: "Personalizado" },
];

const ESTILOS: readonly { valor: ThinkingStyle; etiqueta: string }[] = [
  { valor: "none", etiqueta: "No lo admite" },
  { valor: "chat-template", etiqueta: "Plantilla de chat (Nemotron, Qwen)" },
  { valor: "reasoning-effort", etiqueta: "reasoning_effort (Kimi, DeepSeek)" },
];

const ETIQUETA_SECCION: Record<Seccion, string> = { modelo: "Modelo", memoria: "Memoria", proactiva: "Maca proactiva", avanzado: "Avanzado" };

const PRESET_DE_NIVEL = { low: "bajo", medium: "medio", high: "alto" } as const;

const AYUDA_ESFUERZO = "Más esfuerzo piensa más antes de responder: tarda más y gasta más tokens.";
const AYUDA_EFFORT = "Este modelo recibe el esfuerzo como low, medium o high.";
const AYUDA_CLAUDE = "Más esfuerzo piensa más antes de responder: tarda más y gasta más de tu cuota.";
const AYUDA_AVANZADO_CLAUDE = "Claude Code no usa temperatura, Top P ni máximo de tokens. Ajusta su esfuerzo en la sección Modelo.";
const AYUDA_OLLAMA = "Ollama no admite razonamiento configurable todavía";

type Carga = { fase: "cargando" } | { fase: "error"; mensaje: string } | { fase: "lista"; catalogo: Catalogo };

type Campos = {
  esfuerzo: Esfuerzo | null;
  presupuesto: string;
  temperatura: string;
  topP: string;
  maxTokens: string;
};

function camposDe(params: GenerationParams | undefined): Campos {
  return {
    esfuerzo: esfuerzoDe(params?.thinking),
    presupuesto: params?.thinking?.budgetTokens?.toString() ?? "",
    temperatura: params?.temperature?.toString() ?? "",
    topP: params?.topP?.toString() ?? "",
    maxTokens: params?.maxOutputTokens?.toString() ?? "",
  };
}

function proveedorDe(config: AppConfig, id: string): ProviderConfig | undefined {
  return config.providers.find((entrada) => entrada.id === id);
}

function estiloInicial(config: AppConfig, proveedor: string, modelo: string): ThinkingStyle {
  const provider = proveedorDe(config, proveedor);
  if (provider?.kind !== "openai-compatible") return "none";
  const guardado = config.generation[modelKey({ provider: proveedor, model: modelo })]?.thinkingStyle;
  return guardado ?? estiloSugerido(modelo) ?? provider.thinking;
}

type AjustesAppProps = {
  abierto: boolean;
  alCerrar: () => void;
  alAvisar: (aviso: Aviso) => void;
};

/** Diálogo «Ajustes» de la app: modelo global, esfuerzo de razonamiento y parámetros de generación. */
export function AjustesApp({ abierto, alCerrar, alAvisar }: AjustesAppProps) {
  const [carga, setCarga] = useState<Carga>({ fase: "cargando" });
  const [seccion, setSeccion] = useState<Seccion>("modelo");
  const [proveedor, setProveedor] = useState("");
  const [modelo, setModelo] = useState("");
  const [campos, setCampos] = useState<Campos>(camposDe(undefined));
  const [esfuerzoClaude, setEsfuerzoClaude] = useState<EsfuerzoClaude>("medium");
  const [estilo, setEstilo] = useState<ThinkingStyle>("none");
  const [memoria, setMemoria] = useState<CamposMemoria>({ enabled: true, personaInGit: true, proveedor: "", modelo: "" });
  const [proactiva, setProactiva] = useState<CamposProactividad>({ enabled: false, router: "laya", umbral: 0.6, enfriamiento: "10" });
  const [errores, setErrores] = useState<ErroresAjustes>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const grupoId = useId();

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setCarga({ fase: "cargando" });
    setSeccion("modelo");
    setErrores({});
    setErrorGeneral(null);
    cargarCatalogo()
      .then((catalogo) => {
        if (!vigente) return;
        const { defaultModel, generation } = catalogo.config;
        setProveedor(defaultModel.provider);
        setModelo(defaultModel.model);
        setCampos(camposDe(generation[modelKey(defaultModel)]));
        setEstilo(estiloInicial(catalogo.config, defaultModel.provider, defaultModel.model));
        setEsfuerzoClaude(proveedorClaudeCode(catalogo.config, defaultModel.provider)?.effort ?? "medium");
        setMemoria(camposMemoriaDe(catalogo.config));
        setProactiva(camposProactividadDe(catalogo.config));
        setCarga({ fase: "lista", catalogo });
      })
      .catch((fallo: unknown) => {
        if (!vigente) return;
        setCarga({
          fase: "error",
          mensaje: fallo instanceof ApiError ? fallo.message : "No pude cargar los ajustes. Vuelve a intentarlo.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);

  const catalogo = carga.fase === "lista" ? carga.catalogo : null;
  const config = catalogo?.config ?? null;
  const elegido = config ? proveedorDe(config, proveedor) : undefined;
  const esClaudeCode = elegido?.kind === "claude-code";
  const esOpenAI = elegido?.kind === "openai-compatible";
  const soportaEsfuerzo = elegido?.kind === "ollama" ? false : esOpenAI ? estilo !== "none" : true;
  const soloNiveles = esOpenAI && estilo === "reasoning-effort";
  const esfuerzoGuardable: Esfuerzo | null =
    soloNiveles && campos.esfuerzo === "personalizado"
      ? PRESET_DE_NIVEL[effortFromBudget(Number(campos.presupuesto) || undefined)]
      : campos.esfuerzo;
  const esfuerzoVisible: Esfuerzo = esfuerzoGuardable ?? "apagado";

  function cambiarModelo(texto: string) {
    setModelo(texto);
    if (!config) return;
    setEstilo(estiloInicial(config, proveedor, texto.trim()));
  }

  function cambiar(patch: Partial<Campos>) {
    setCampos((actuales) => ({ ...actuales, ...patch }));
  }

  function cambiarProveedor(id: string) {
    if (!config) return;
    setProveedor(id);
    const ref: ModelRef = config.defaultModel;
    const mismo = id === ref.provider;
    setModelo(mismo ? ref.model : "");
    setEstilo(estiloInicial(config, id, mismo ? ref.model : ""));
    setCampos(camposDe(mismo ? config.generation[modelKey(ref)] : undefined));
    setEsfuerzoClaude(proveedorClaudeCode(config, id)?.effort ?? "medium");
    setErrores({});
  }

  async function guardar() {
    if (!catalogo) return;
    const entrada = catalogo.proveedores.find((candidato) => candidato.id === proveedor);
    const cambiaProveedor = proveedor !== catalogo.config.defaultModel.provider;
    if (!entrada || (cambiaProveedor && !proveedorElegible(entrada))) {
      setErrorGeneral(entrada?.motivo ? `${proveedor}: ${entrada.motivo}. Elige otro proveedor.` : "Elige un proveedor.");
      setSeccion("modelo");
      return;
    }
    const nombre = modelo.trim();
    if (nombre === "") {
      setErrorGeneral("Escribe el nombre del modelo.");
      setSeccion("modelo");
      return;
    }
    const memoriaGuardable = memoriaDesdeCampos(catalogo.config.memory, memoria);
    if (!memoriaGuardable.ok) {
      setErrorGeneral(memoriaGuardable.error);
      setSeccion("memoria");
      return;
    }
    const proactivaGuardable = proactividadDesdeCampos(catalogo.config, proactiva);
    if (!proactivaGuardable.ok) {
      setErrorGeneral(proactivaGuardable.error);
      setSeccion("proactiva");
      return;
    }
    const memoriaEntrada = catalogo.proveedores.find((candidato) => candidato.id === memoria.proveedor);
    if (memoria.enabled && memoria.proveedor !== camposMemoriaDe(catalogo.config).proveedor && !(memoriaEntrada && proveedorElegible(memoriaEntrada))) {
      setErrorGeneral(`${memoria.proveedor}: ${memoriaEntrada?.motivo ?? "no está configurado"}. Elige otro proveedor para la memoria.`);
      setSeccion("memoria");
      return;
    }
    const defaultModel: ModelRef = { provider: proveedor, model: nombre };
    const clave = modelKey(defaultModel);
    setErrorGeneral(null);
    setGuardando(true);
    try {
      const actual = await getConfig();
      const resultado = esClaudeCode
        ? { ok: true as const, params: actual.generation[clave] ?? {} }
        : parametrosDe({ ...campos, esfuerzo: soportaEsfuerzo ? esfuerzoGuardable : null }, actual.generation[clave]?.thinking);
      if (!resultado.ok) {
        setErrores(resultado.errores);
        const enModelo = resultado.errores.presupuesto !== undefined;
        setSeccion(enModelo ? "modelo" : "avanzado");
        return;
      }
      setErrores({});
      const { generation } = actual;
      const siguiente: AppConfig = {
        ...actual,
        defaultModel,
        memory: memoriaGuardable.memory,
        buddy: proactivaGuardable.buddy,
        router: proactivaGuardable.router,
        providers: actual.providers.map((candidato) =>
          candidato.id !== proveedor || candidato.kind === "ollama"
            ? candidato
            : {
                ...candidato,
                models: candidato.models.includes(nombre) ? candidato.models : [...candidato.models, nombre],
                ...(candidato.kind === "claude-code" ? { effort: esfuerzoClaude } : {}),
              },
        ),
        generation: { ...generation },
      };
      const proveedorActual = proveedorDe(actual, proveedor);
      const params: GenerationParams = { ...resultado.params };
      if (proveedorActual?.kind === "openai-compatible" && estilo !== proveedorActual.thinking) {
        params.thinkingStyle = estilo;
      }
      if (Object.keys(params).length > 0) siguiente.generation[clave] = params;
      else delete siguiente.generation[clave];
      await putConfig(siguiente);
      window.dispatchEvent(new Event(EVENTO_CONFIG));
      alAvisar({ texto: `Guardaste los ajustes de «${nombre}».`, tipo: "listo" });
      alCerrar();
    } catch (fallo) {
      const mensaje = fallo instanceof ApiError ? fallo.message : "No pude guardar los ajustes. Vuelve a intentarlo.";
      setErrorGeneral(mensaje);
      alAvisar({ texto: mensaje, tipo: "error" });
    } finally {
      setGuardando(false);
    }
  }

  const ayudaEsfuerzo = elegido?.kind === "ollama" ? AYUDA_OLLAMA : soloNiveles ? AYUDA_EFFORT : AYUDA_ESFUERZO;

  return (
    <Dialogo
      abierto={abierto}
      titulo="Ajustes"
      descripcion="Valen para todas las notas que no tienen modelo propio."
      alCerrar={alCerrar}
      alEnviar={() => void guardar()}
      sinValidacionNativa
      acciones={
        <>
          <Boton variante="texto" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton variante="principal" type="submit" cargando={guardando} disabled={carga.fase !== "lista"}>
            Guardar ajustes
          </Boton>
        </>
      }
    >
      <div className="ajustes-app">
        {carga.fase === "cargando" ? <div className="esqueleto" aria-hidden="true" /> : null}
        {carga.fase === "error" ? (
          <p className="barra-aviso barra-aviso-error" role="alert">
            {carga.mensaje}
          </p>
        ) : null}
        {catalogo ? (
          <>
            <Pestanas etiqueta="Secciones de ajustes" opciones={SECCIONES} valor={seccion} alCambiar={setSeccion} />
            <div className="ajustes-seccion" role="tabpanel" aria-label={ETIQUETA_SECCION[seccion]}>
              {seccion === "modelo" ? (
                <>
                  <CampoModelo
                    proveedores={catalogo.proveedores}
                    proveedor={proveedor}
                    alCambiarProveedor={cambiarProveedor}
                    modelo={modelo}
                    alCambiarModelo={cambiarModelo}
                    etiquetaProveedor="Proveedor"
                  />
                  {esOpenAI ? (
                    <div className="campo">
                      <label htmlFor={`${grupoId}-estilo`} className="campo-etiqueta">
                        Cómo pide razonamiento este modelo
                      </label>
                      <select
                        id={`${grupoId}-estilo`}
                        className="campo-control campo-select"
                        value={estilo}
                        onChange={(evento) => setEstilo(evento.target.value as ThinkingStyle)}
                      >
                        {ESTILOS.map((opcion) => (
                          <option key={opcion.valor} value={opcion.valor}>
                            {opcion.etiqueta}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  {esClaudeCode ? (
                    <fieldset className="segmentos-grupo">
                      <legend className="campo-etiqueta">Esfuerzo</legend>
                      <div className="segmentos">
                        {NIVELES_CLAUDE.map((nivel) => (
                          <label key={nivel.valor} className="segmento">
                            <input
                              type="radio"
                              name={`${grupoId}-esfuerzo-claude`}
                              value={nivel.valor}
                              checked={esfuerzoClaude === nivel.valor}
                              onChange={() => setEsfuerzoClaude(nivel.valor)}
                            />
                            <span>{nivel.etiqueta}</span>
                          </label>
                        ))}
                      </div>
                      <span className="campo-ayuda">{AYUDA_CLAUDE}</span>
                    </fieldset>
                  ) : (
                  <fieldset className="segmentos-grupo" disabled={!soportaEsfuerzo}>
                    <legend className="campo-etiqueta">Esfuerzo de razonamiento</legend>
                    <div className="segmentos">
                      {NIVELES.map((nivel) => (
                        <label key={nivel.valor} className="segmento">
                          <input
                            type="radio"
                            disabled={soloNiveles && nivel.valor === "personalizado"}
                            name={`${grupoId}-esfuerzo`}
                            value={nivel.valor}
                            checked={esfuerzoVisible === nivel.valor}
                            onChange={() => cambiar({ esfuerzo: nivel.valor })}
                          />
                          <span>{nivel.etiqueta}</span>
                        </label>
                      ))}
                    </div>
                    <span className="campo-ayuda">{ayudaEsfuerzo}</span>
                  </fieldset>
                  )}
                  {!esClaudeCode && soportaEsfuerzo && !soloNiveles && esfuerzoVisible === "personalizado" ? (
                    <Campo
                      etiqueta="Presupuesto de razonamiento (tokens)"
                      type="number"
                      inputMode="numeric"
                      min={128}
                      max={131072}
                      step={1}
                      value={campos.presupuesto}
                      onChange={(evento) => cambiar({ presupuesto: evento.target.value })}
                      error={errores.presupuesto ?? null}
                    />
                  ) : null}
                </>
              ) : seccion === "memoria" ? (
                <>
                  <label className="ajuste-casilla">
                    <input
                      type="checkbox"
                      checked={memoria.enabled}
                      onChange={(evento) => setMemoria((actual) => ({ ...actual, enabled: evento.target.checked }))}
                    />
                    <span>Que Maca recuerde lo que aprende</span>
                  </label>
                  <span className="campo-ayuda">
                    Después de cada turno, Maca anota decisiones y correcciones de la carpeta. Lo lee antes del siguiente turno.
                  </span>
                  <fieldset className="ajuste-grupo" disabled={!memoria.enabled}>
                    <legend className="campo-etiqueta">Modelo que escribe la memoria</legend>
                    <CampoModelo
                      proveedores={catalogo.proveedores}
                      proveedor={memoria.proveedor}
                      alCambiarProveedor={(id) => setMemoria((actual) => ({ ...actual, proveedor: id }))}
                      modelo={memoria.modelo}
                      alCambiarModelo={(texto) => setMemoria((actual) => ({ ...actual, modelo: texto }))}
                      etiquetaProveedor="Proveedor"
                    />
                  </fieldset>
                  <label className="ajuste-casilla">
                    <input
                      type="checkbox"
                      checked={memoria.personaInGit}
                      onChange={(evento) => setMemoria((actual) => ({ ...actual, personaInGit: evento.target.checked }))}
                    />
                    <span>Guardar mi perfil en el historial de git</span>
                  </label>
                  <span className="campo-ayuda">
                    Tu perfil dice cómo prefieres trabajar. Si lo desactivas, queda solo en esta computadora y no viaja con tus notas.
                  </span>
                </>
              ) : seccion === "proactiva" ? (
                <SeccionProactiva
                  campos={proactiva}
                  alCambiar={(patch) => setProactiva((actual) => ({ ...actual, ...patch }))}
                />
              ) : esClaudeCode ? (
                <p className="campo-ayuda">{AYUDA_AVANZADO_CLAUDE}</p>
              ) : (
                <>
                  <Campo
                    etiqueta="Temperatura"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={2}
                    step={0.1}
                    value={campos.temperatura}
                    onChange={(evento) => cambiar({ temperatura: evento.target.value })}
                    placeholder="Del proveedor"
                    ayuda="De 0 a 2. Más alta es más creativa. Vacío usa el valor del proveedor."
                    error={errores.temperatura ?? null}
                  />
                  <Campo
                    etiqueta="Top P"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={1}
                    step={0.05}
                    value={campos.topP}
                    onChange={(evento) => cambiar({ topP: evento.target.value })}
                    placeholder="Del proveedor"
                    ayuda="De 0 a 1. Vacío usa el valor del proveedor."
                    error={errores.topP ?? null}
                  />
                  <Campo
                    etiqueta="Máximo de tokens de salida"
                    type="number"
                    inputMode="numeric"
                    min={256}
                    max={131072}
                    step={1}
                    value={campos.maxTokens}
                    onChange={(evento) => cambiar({ maxTokens: evento.target.value })}
                    placeholder="Del proveedor"
                    ayuda="De 256 a 131072. Vacío usa el valor del proveedor."
                    error={errores.maxTokens ?? null}
                  />
                </>
              )}
            </div>
            {errorGeneral ? (
              <p className="mensaje-error" role="alert">
                {errorGeneral}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialogo>
  );
}
