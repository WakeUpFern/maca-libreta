"use client";

import { useEffect, useId, useState } from "react";
import { modelKey } from "../../../core/generation";
import type { AppConfig, GenerationParams, ModelRef, ProviderConfig } from "../../../core/schemas";
import { ApiError, getConfig, putConfig } from "../api";
import { esfuerzoDe, parametrosDe, type Esfuerzo, type ErroresAjustes } from "../esfuerzo";
import { cargarCatalogo, type Catalogo } from "../modelos";
import type { Aviso } from "./AvisoFlotante";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import { CampoModelo } from "./CampoModelo";
import { Dialogo } from "./Dialogo";
import { Pestanas } from "./Pestanas";

type Seccion = "modelo" | "avanzado";

const SECCIONES = [
  { valor: "modelo", etiqueta: "Modelo" },
  { valor: "avanzado", etiqueta: "Avanzado" },
] as const;

const NIVELES: readonly { valor: Esfuerzo; etiqueta: string }[] = [
  { valor: "apagado", etiqueta: "Apagado" },
  { valor: "bajo", etiqueta: "Bajo" },
  { valor: "medio", etiqueta: "Medio" },
  { valor: "alto", etiqueta: "Alto" },
  { valor: "personalizado", etiqueta: "Personalizado" },
];

const AYUDA_ESFUERZO = "Más esfuerzo piensa más antes de responder: tarda más y gasta más tokens.";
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
  const [plantilla, setPlantilla] = useState(false);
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
    setPlantilla(false);
    cargarCatalogo()
      .then((catalogo) => {
        if (!vigente) return;
        const { defaultModel, generation } = catalogo.config;
        setProveedor(defaultModel.provider);
        setModelo(defaultModel.model);
        setCampos(camposDe(generation[modelKey(defaultModel)]));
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
  const sinPlantilla = elegido?.kind === "openai-compatible" && elegido.thinking === "none";
  const soportaEsfuerzo = elegido?.kind === "ollama" ? false : sinPlantilla ? plantilla : true;
  const esfuerzoVisible: Esfuerzo = campos.esfuerzo ?? "apagado";

  function cambiar(patch: Partial<Campos>) {
    setCampos((actuales) => ({ ...actuales, ...patch }));
  }

  function cambiarProveedor(id: string) {
    if (!config) return;
    setProveedor(id);
    setPlantilla(false);
    const ref: ModelRef = config.defaultModel;
    const mismo = id === ref.provider;
    setModelo(mismo ? ref.model : "");
    setCampos(camposDe(mismo ? config.generation[modelKey(ref)] : undefined));
    setErrores({});
  }

  async function guardar() {
    if (!catalogo) return;
    const entrada = catalogo.proveedores.find((candidato) => candidato.id === proveedor);
    const cambiaProveedor = proveedor !== catalogo.config.defaultModel.provider;
    if (!entrada || (cambiaProveedor && !entrada.configurado)) {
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
    const defaultModel: ModelRef = { provider: proveedor, model: nombre };
    const clave = modelKey(defaultModel);
    setErrorGeneral(null);
    setGuardando(true);
    try {
      const actual = await getConfig();
      const resultado = parametrosDe(
        { ...campos, esfuerzo: soportaEsfuerzo ? campos.esfuerzo : null },
        actual.generation[clave]?.thinking,
      );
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
        providers: actual.providers.map((candidato) =>
          candidato.id === proveedor && candidato.kind === "openai-compatible" && plantilla && candidato.thinking === "none"
            ? { ...candidato, thinking: "chat-template" }
            : candidato,
        ),
        generation: { ...generation },
      };
      if (Object.keys(resultado.params).length > 0) siguiente.generation[clave] = resultado.params;
      else delete siguiente.generation[clave];
      await putConfig(siguiente);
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

  const ayudaEsfuerzo = elegido?.kind === "ollama" ? AYUDA_OLLAMA : AYUDA_ESFUERZO;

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
            <div className="ajustes-seccion" role="tabpanel" aria-label={seccion === "modelo" ? "Modelo" : "Avanzado"}>
              {seccion === "modelo" ? (
                <>
                  <CampoModelo
                    proveedores={catalogo.proveedores}
                    proveedor={proveedor}
                    alCambiarProveedor={cambiarProveedor}
                    modelo={modelo}
                    alCambiarModelo={setModelo}
                    etiquetaProveedor="Proveedor"
                  />
                  {sinPlantilla ? (
                    <label className="ajustes-casilla">
                      <input type="checkbox" checked={plantilla} onChange={(evento) => setPlantilla(evento.target.checked)} />
                      <span>Este proveedor acepta razonamiento por plantilla (NVIDIA NIM, vLLM)</span>
                    </label>
                  ) : null}
                  <fieldset className="segmentos-grupo" disabled={!soportaEsfuerzo}>
                    <legend className="campo-etiqueta">Esfuerzo de razonamiento</legend>
                    <div className="segmentos">
                      {NIVELES.map((nivel) => (
                        <label key={nivel.valor} className="segmento">
                          <input
                            type="radio"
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
                  {soportaEsfuerzo && esfuerzoVisible === "personalizado" ? (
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
