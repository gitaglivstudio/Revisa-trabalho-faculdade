const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();
// No Render a porta vem de uma variável; no seu computador usa 3000
const PORTA = process.env.PORT || 3000;

// Atrás do proxy do Render, para o cookie seguro funcionar em https
app.set("trust proxy", 1);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ----- Sessões -----
// Cada navegador recebe um código (cookie) e tem os seus próprios dados.
// Tudo fica na memória: some se o servidor reiniciar.
const sessoes = new Map();
const DURACAO_MAXIMA_MS = 6 * 60 * 60 * 1000; // sessão sem uso por 6 horas é apagada

function lerCookie(req, nome) {
  const cabecalho = req.headers.cookie || "";
  for (const parte of cabecalho.split(";")) {
    const [chave, ...resto] = parte.trim().split("=");
    if (chave === nome) return resto.join("=");
  }
  return null;
}

// Antes de cada rota da API: acha (ou cria) os dados deste navegador
app.use("/api", (req, res, next) => {
  let id = lerCookie(req, "sid");
  let dados = id ? sessoes.get(id) : null;

  if (!dados) {
    id = crypto.randomUUID();
    dados = { aluno: null, materias: [], proximoId: 1, ultimoAcesso: Date.now() };
    sessoes.set(id, dados);
    res.cookie("sid", id, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      maxAge: DURACAO_MAXIMA_MS,
      path: "/"
    });
  }

  dados.ultimoAcesso = Date.now();
  req.dados = dados;
  next();
});

// Limpa a cada 30 minutos as sessões abandonadas
setInterval(() => {
  const agora = Date.now();
  for (const [id, dados] of sessoes) {
    if (agora - dados.ultimoAcesso > DURACAO_MAXIMA_MS) sessoes.delete(id);
  }
}, 30 * 60 * 1000).unref();

// ----- Aluno -----

// Salva o nome do aluno
app.post("/api/aluno", (req, res) => {
  const nome = String(req.body.nome || "").trim().slice(0, 60);
  if (!nome) {
    return res.status(400).json({ erro: "Digite o seu nome." });
  }
  req.dados.aluno = { nome };
  res.status(201).json(req.dados.aluno);
});

// Devolve o aluno (ou null se ainda não digitou o nome)
app.get("/api/aluno", (req, res) => {
  res.json(req.dados.aluno);
});

// ----- Matérias -----

// Adiciona uma matéria (começa sempre como PENDENTE)
app.post("/api/materias", (req, res) => {
  const nome = String(req.body.nome || "").trim().slice(0, 60);
  const descricao = String(req.body.descricao || "").trim().slice(0, 500);
  if (!nome) {
    return res.status(400).json({ erro: "Digite o nome da matéria." });
  }
  const materia = { id: req.dados.proximoId++, nome, descricao, status: "PENDENTE" };
  req.dados.materias.push(materia);
  res.status(201).json(materia);
});

// Lista as matérias
app.get("/api/materias", (req, res) => {
  res.json(req.dados.materias);
});

// Altera nome e descrição de uma matéria
app.put("/api/materias/:id", (req, res) => {
  const materia = req.dados.materias.find((m) => m.id === Number(req.params.id));
  if (!materia) {
    return res.status(404).json({ erro: "Matéria não encontrada." });
  }
  const nome = String(req.body.nome || "").trim().slice(0, 60);
  const descricao = String(req.body.descricao || "").trim().slice(0, 500);
  if (!nome) {
    return res.status(400).json({ erro: "Digite o nome da matéria." });
  }
  materia.nome = nome;
  materia.descricao = descricao;
  res.json(materia);
});

// Marca uma matéria como PENDENTE ou CONCLUIDA
app.patch("/api/materias/:id/status", (req, res) => {
  const materia = req.dados.materias.find((m) => m.id === Number(req.params.id));
  if (!materia) {
    return res.status(404).json({ erro: "Matéria não encontrada." });
  }
  const status = req.body.status;
  if (status !== "PENDENTE" && status !== "CONCLUIDA") {
    return res.status(400).json({ erro: "Status inválido." });
  }
  materia.status = status;
  res.json(materia);
});

// Exclui uma matéria
app.delete("/api/materias/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!req.dados.materias.some((m) => m.id === id)) {
    return res.status(404).json({ erro: "Matéria não encontrada." });
  }
  req.dados.materias = req.dados.materias.filter((m) => m.id !== id);
  res.status(204).end();
});

app.listen(PORTA, () => {
  console.log(`Revisa rodando na porta ${PORTA}`);
});
