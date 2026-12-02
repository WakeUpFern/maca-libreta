import { createServer } from "node:http";

const PORT = Number(process.env.MACA_FAKE_ROUTER_PORT ?? 3101);
const SILENCIO = "SILENCIO";

function respuesta(state) {
  const calla = state.includes(SILENCIO);
  return {
    answers: {
      intervenir: { type: "noul", noul: calla ? 0.1 : 0.95 },
      como: {
        type: "choice",
        choice: calla ? "callar" : "explicar",
        probabilities: calla ? { callar: 0.9, explicar: 0.1 } : { explicar: 0.9, callar: 0.1 },
        answer_confidence: 0.9,
        route: "auto",
      },
    },
  };
}

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end('{"status":"ok"}');
    return;
  }
  if (req.method === "POST" && req.url === "/v1/systemone") {
    let cuerpo = "";
    req.on("data", (trozo) => (cuerpo += trozo));
    req.on("end", () => {
      const { state } = JSON.parse(cuerpo);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(respuesta(String(state))));
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, "127.0.0.1");
