/* =====================================================================
   CONTEÚDOS EDITÁVEIS E MODO DE EDIÇÃO DO SECRETARIADO
   - Para todos os visitantes: aplica os textos, a equipa, os panfletos,
     as notícias e os contactos que o secretariado alterou no site.
   - Para as contas do secretariado (coleção "editores" no Firestore):
     mostra a barra "Secretariado" com o modo de edição e os painéis.
   Não é preciso alterar este ficheiro. Ver INSTRUCOES-EDICAO.md.
   ===================================================================== */
import { AUTH_CONFIG } from "./configuracao-conta.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const configurado = !String(AUTH_CONFIG.firebase.apiKey).includes("COLE_AQUI");
const PAGINA = ((location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "")) || "index";
const CACHE = "usf-conteudos-v1:";

let db = null, auth = null, fs = null, fa = null, utilizador = null, editor = false, emailAutorizado = false;

/* E-mails do secretariado com acesso ao modo de edição.
   Outros e-mails acrescentam-se no próprio site: Secretariado → Acessos.
   (Esta lista tem de ser igual à de firestore.rules.) */
const EMAILS_BASE = ["rui.lima@ulssjoao.min-saude.pt"];
const normalizar = e => String(e || "").trim().toLowerCase();
async function lerListaEmails() {
  try { const s = await fs.getDoc(fs.doc(db, "acessos", "emails")); return s.exists() ? (s.data().lista || []).map(normalizar) : []; }
  catch (_) { return []; }
}
/* Devolve { editor, autorizado }: autorizado = e-mail na lista (mesmo que ainda não confirmado) */
async function verificarEditor(u) {
  if (!u) return { editor: false, autorizado: false };
  try { if ((await fs.getDoc(fs.doc(db, "editores", u.uid))).exists()) return { editor: true, autorizado: true }; } catch (_) {}
  const email = normalizar(u.email);
  if (!email) return { editor: false, autorizado: false };
  const autorizado = EMAILS_BASE.includes(email) || (await lerListaEmails()).includes(email);
  return { editor: autorizado && u.emailVerified, autorizado };
}
let resolverPronto;
const pronto = new Promise(r => (resolverPronto = r));

/* ---------- Utilitários ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lerCache = k => { try { return JSON.parse(localStorage.getItem(CACHE + k)); } catch (_) { return null; } };
const gravarCache = (k, v) => { try { v == null ? localStorage.removeItem(CACHE + k) : localStorage.setItem(CACHE + k, JSON.stringify(v)); } catch (_) {} };
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const iniciaisDe = nome => (typeof window.iniciais === "function" ? window.iniciais(nome || "") : "");
const hoje = () => new Date().toISOString().slice(0, 10);
const slug = t => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
function el(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }

/* ---------- Limpeza do HTML guardado (segurança) ---------- */
const TAGS_OK = new Set("P BR B STRONG I EM U S UL OL LI A H2 H3 H4 DIV SPAN SMALL BLOCKQUOTE HR TABLE THEAD TBODY TR TD TH SVG PATH CIRCLE RECT LINE POLYLINE POLYGON G TIME".split(" "));
const TAGS_FORA = new Set("SCRIPT STYLE IFRAME OBJECT EMBED LINK META FORM INPUT BUTTON TEXTAREA SELECT TEMPLATE NOSCRIPT VIDEO AUDIO IMG".split(" "));
const ATR_OK = new Set(["class", "href", "target", "rel", "colspan", "rowspan", "viewbox", "d", "cx", "cy", "r", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "rx", "ry", "points", "fill", "stroke", "stroke-width", "xmlns", "datetime", "title", "id"]);
function limparNo(no) {
  for (const f of [...no.childNodes]) {
    if (f.nodeType === 8) { f.remove(); continue; }
    if (f.nodeType !== 1) continue;
    const nome = f.nodeName.toUpperCase();
    if (TAGS_FORA.has(nome) || f.classList.contains("ed-ui")) { f.remove(); continue; }
    if (!TAGS_OK.has(nome)) { limparNo(f); f.replaceWith(...f.childNodes); continue; }
    for (const a of [...f.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith("data-") && !/^data-(editavel|lista|ref)/.test(n)) continue;
      if (!ATR_OK.has(n)) { f.removeAttribute(a.name); continue; }
      if (n === "href" && !/^(https?:|mailto:|tel:|#|[\w./-]+(\?[^\s"]*)?(#[\w-]*)?$)/i.test(a.value.trim())) f.removeAttribute(a.name);
    }
    if (nome === "A" && /^https?:/i.test(f.getAttribute("href") || "")) { f.setAttribute("target", "_blank"); f.setAttribute("rel", "noopener"); }
    limparNo(f);
  }
}
function limparHtml(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  limparNo(t.content);
  return t.innerHTML.replace(/\s+contenteditable="[^"]*"/g, "").trim();
}

/* =====================================================================
   1. APLICAR CONTEÚDOS (todos os visitantes)
   ===================================================================== */
const ORIGINAL = {};
$$("[data-editavel],[data-lista]").forEach(e => { ORIGINAL[e.dataset.editavel || e.dataset.lista] = e.innerHTML; });
const chaveDe = e => e.dataset.editavel || e.dataset.lista;

/* --- Contactos e horário --- */
function aplicarGeral(g) {
  if (!g) return;
  const C = window.CONFIG || (typeof CONFIG !== "undefined" ? CONFIG : null);
  for (const k of ["telefone", "email", "morada", "codigoPostal", "horario"]) {
    if (!g[k]) continue;
    if (C) C[k] = g[k];
    $$(`[data-config="${k}"]`).forEach(e => { e.textContent = g[k]; });
  }
  if (g.telefone) {
    const link = "+351" + g.telefone.replace(/\D/g, "").replace(/^351/, "");
    if (C) C.telefoneLink = link;
    $$("[data-config-tel]").forEach(a => { a.href = "tel:" + link; });
  }
  if (g.email) $$("[data-config-mail]").forEach(a => { a.href = "mailto:" + g.email; });
  const capa = $(".capa[data-foto]");
  if (capa && g.fotoEdificio) urlImagem(g.fotoEdificio).then(url => {
    if (!url) return;
    const im = new Image();
    im.onload = () => { capa.style.backgroundImage = `url("${url}")`; capa.classList.add("tem-foto"); };
    im.src = url;
  });
}

/* --- Textos das páginas --- */
function aplicarBlocos(blocos) {
  $$("[data-editavel],[data-lista]").forEach(e => {
    const k = chaveDe(e);
    const html = blocos && typeof blocos[k] === "string" ? limparHtml(blocos[k]) : ORIGINAL[k];
    if (e.innerHTML !== html) e.innerHTML = html;
  });
}

/* --- Imagens guardadas no site (fotos, capas) --- */
const imagensCache = new Map();
async function urlImagem(ref) {
  if (!ref) return "";
  if (!ref.startsWith("img:")) return ref;
  const id = ref.slice(4);
  if (!imagensCache.has(id)) imagensCache.set(id, (async () => {
    await pronto;
    if (!db) return "";
    try { const s = await fs.getDoc(fs.doc(db, "imagens", id)); return s.exists() ? s.data().dados : ""; }
    catch (_) { return ""; }
  })());
  return imagensCache.get(id);
}
function mostrarFotos(raiz) {
  $$(".foto[data-ref]", raiz).forEach(async f => {
    const url = await urlImagem(f.dataset.ref);
    if (!url) return;
    const im = new Image();
    im.onload = () => { f.style.backgroundImage = `url("${url}")`; f.classList.add("tem-foto"); };
    im.src = url;
  });
}

/* --- Equipa (Quem Somos) --- */
const caixaEquipa = document.getElementById("equipa-conteudo");
function lerEquipaDaPagina() {
  if (!caixaEquipa) return null;
  const pessoa = m => ({ nome: (m.querySelector("span:last-child")?.textContent || "").trim(), foto: m.querySelector(".foto")?.dataset.foto || "" });
  const cartoes = $$(".grid:first-child > .card", caixaEquipa);
  return {
    coordenacao: cartoes[0] ? $$(".membro", cartoes[0]).map(pessoa) : [],
    conselho: cartoes[1] ? $$(".membro", cartoes[1]).map(pessoa) : [],
    equipas: $$(".card.equipa", caixaEquipa).map(c => {
      const [m, e, s] = $$(".membro", c).map(pessoa);
      return { medico: m || { nome: "", foto: "" }, enfermeiro: e || { nome: "", foto: "" }, secretario: s || { nome: "", foto: "" } };
    }),
    internos: $$(".card.internos .membro", caixaEquipa).map(pessoa)
  };
}
const EQUIPA_BASE = lerEquipaDaPagina();
let equipaAtual = EQUIPA_BASE;

function htmlMembro(p) {
  if (!p || !p.nome) return "";
  return `<div class="membro"><span class="foto" data-ref="${esc(p.foto || "")}">${esc(iniciaisDe(p.nome))}</span><span>${esc(p.nome)}</span></div>`;
}
function aplicarEquipa(eq) {
  if (!caixaEquipa || !eq) return;
  equipaAtual = eq;
  caixaEquipa.innerHTML = `
  <div class="grid">
    <div class="card"><h3>Coordenação</h3>${(eq.coordenacao || []).map(htmlMembro).join("")}</div>
    <div class="card"><h3>Conselho Técnico</h3>${(eq.conselho || []).map(htmlMembro).join("")}</div>
  </div>
  <h3 class="team-h">Equipas de Família</h3>
  <div class="grid">${(eq.equipas || []).map(t => `<div class="card equipa">${htmlMembro(t.medico)}${htmlMembro(t.enfermeiro)}${htmlMembro(t.secretario)}</div>`).join("")}</div>
  ${(eq.internos || []).length ? `<h3 class="team-h">Médicos Internos</h3>
  <div class="card internos"><div class="grid" style="gap:0 18px">${eq.internos.map(htmlMembro).join("")}</div></div>` : ""}`;
  mostrarFotos(caixaEquipa);
}

/* --- Panfletos (Educação para a Saúde) --- */
const caixaPanfletos = document.getElementById("panfletos-lista");
const PANFLETOS_BASE = caixaPanfletos ? $$("a.panfleto", caixaPanfletos).map(a => ({
  titulo: $(".panfleto-texto b", a)?.textContent.trim() || "",
  subtitulo: $(".panfleto-texto small", a)?.textContent.trim() || "",
  pdf: a.getAttribute("href") || "",
  imagem: $("img", a)?.getAttribute("src") || ""
})) : null;
let panfletosAtuais = PANFLETOS_BASE;

function aplicarPanfletos(lista) {
  if (!caixaPanfletos || !lista) return;
  panfletosAtuais = lista;
  caixaPanfletos.innerHTML = lista.map((p, i) => {
    const ficheiro = (p.pdf || "").startsWith("ficheiro:") ? p.pdf.slice(9) : "";
    return `<a class="panfleto" href="${ficheiro ? "#" : esc(p.pdf)}" ${ficheiro ? `data-ficheiro="${esc(ficheiro)}"` : 'target="_blank" rel="noopener"'}>
      ${p.imagem ? `<img data-i="${i}" alt="Panfleto: ${esc(p.titulo)}" loading="lazy" width="420" height="594">` : `<span class="panfleto-capa"><b>${esc(p.titulo)}</b><small>USF Covelo</small></span>`}
      <span class="panfleto-texto"><b>${esc(p.titulo)}</b>${p.subtitulo ? `<small>${esc(p.subtitulo)}</small>` : ""}<span class="ligacao-seta">Abrir panfleto (PDF)&nbsp;→</span></span>
    </a>`;
  }).join("");
  $$("img[data-i]", caixaPanfletos).forEach(async im => { im.src = await urlImagem(lista[+im.dataset.i].imagem); });
}

/* --- Ficheiros PDF guardados no site --- */
async function lerFicheiro(id) {
  await pronto;
  const meta = await fs.getDoc(fs.doc(db, "ficheiros", id));
  if (!meta.exists()) throw new Error("Ficheiro não encontrado");
  const m = meta.data();
  const partes = await Promise.all(Array.from({ length: m.partes }, (_, i) => fs.getDoc(fs.doc(db, "ficheiros", id, "partes", String(i)))));
  const b64 = partes.map(p => p.data().dados).join("");
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m.tipo || "application/pdf" });
}
document.addEventListener("click", async ev => {
  const a = ev.target.closest("a[data-ficheiro]");
  if (!a || document.body.classList.contains("ed-ativo")) return;
  ev.preventDefault();
  const janela = window.open("", "_blank");
  if (janela) janela.document.write("<p style='font-family:sans-serif;padding:20px'>A abrir o panfleto…</p>");
  try {
    const url = URL.createObjectURL(await lerFicheiro(a.dataset.ficheiro));
    if (janela) janela.location.href = url; else location.href = url;
  } catch (e) {
    if (janela) janela.close();
    alert("Não foi possível abrir o ficheiro. Tente mais tarde.");
  }
});

/* --- Notícias --- */
const temNoticias = typeof window.renderNoticias === "function" || typeof renderNoticias === "function";
function noticiasBase() { return typeof NOTICIAS_BASE !== "undefined" ? NOTICIAS_BASE.map(n => ({ ...n })) : []; }
async function carregarNoticias() {
  const base = noticiasBase();
  let docs = [];
  try { docs = (await fs.getDocs(fs.collection(db, "noticias"))).docs.map(d => ({ id: d.id, ...d.data() })); }
  catch (e) { console.warn("Notícias do site indisponíveis:", e); }
  const porId = Object.fromEntries(docs.map(d => [d.id, d]));
  const lista = base.map(n => porId[n.id] ? { ...n, ...porId[n.id], _base: true } : { ...n, _base: true });
  for (const d of docs) if (!base.some(n => n.id === d.id)) lista.push(d);
  return lista;
}
async function aplicarNoticias(lista) {
  const prontas = await Promise.all(lista.map(async n => ({ ...n, ...(typeof n.corpoHtml === "string" ? { corpoHtml: limparHtml(n.corpoHtml) } : {}), capa: await urlImagem(n.capa), imagem: await urlImagem(n.imagem || n.capa) })));
  window.NOTICIAS_SITE = prontas;
  if (typeof renderNoticias === "function") renderNoticias();
}

/* --- Aplicação imediata a partir da memória do navegador (evita "saltos") --- */
aplicarGeral(lerCache("geral"));
aplicarBlocos((lerCache("pagina-" + PAGINA) || {}).blocos);
aplicarEquipa(lerCache("equipa"));
aplicarPanfletos((lerCache("panfletos") || {}).itens);

/* =====================================================================
   2. FIREBASE E DADOS ATUAIS
   ===================================================================== */
async function iniciar() {
  if (!configurado) { resolverPronto(); return; }
  try {
    const [{ initializeApp, getApps }, fAuth, fStore] = await Promise.all([
      import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")
    ]);
    fa = fAuth; fs = fStore;
    const app = getApps().length ? getApps()[0] : initializeApp(AUTH_CONFIG.firebase);
    db = fs.getFirestore(app);
    auth = fa.getAuth(app);
  } catch (e) { console.error("Firebase indisponível:", e); }
  resolverPronto();
  if (!db) { if (temNoticias) window.NOTICIAS_SITE = noticiasBase(), renderNoticias(); return; }

  const ler = async id => { try { const s = await fs.getDoc(fs.doc(db, "conteudos", id)); return s.exists() ? s.data() : null; } catch (_) { return null; } };
  const tarefas = [
    ler("geral").then(g => { gravarCache("geral", g && limparMeta(g)); aplicarGeral(g); }),
    ler("pagina-" + PAGINA).then(p => { gravarCache("pagina-" + PAGINA, p && { blocos: p.blocos }); if (!modoEdicao) aplicarBlocos(p && p.blocos); })
  ];
  if (caixaEquipa) tarefas.push(ler("equipa").then(e => { gravarCache("equipa", e && limparMeta(e)); aplicarEquipa(e ? limparMeta(e) : EQUIPA_BASE); }));
  if (caixaPanfletos) tarefas.push(ler("panfletos").then(p => { gravarCache("panfletos", p && { itens: p.itens }); aplicarPanfletos(p ? p.itens : PANFLETOS_BASE); }));
  if (temNoticias) tarefas.push(carregarNoticias().then(aplicarNoticias));
  await Promise.all(tarefas);

  fa.onAuthStateChanged(auth, async u => {
    utilizador = u;
    ({ editor, autorizado: emailAutorizado } = await verificarEditor(u));
    if (PAGINA === "secretariado") paginaSecretariado();
    if (editor) mostrarBarra(); else removerBarra();
  });
}
function limparMeta(o) { const c = { ...o }; delete c.atualizadoPor; delete c.atualizadoEm; return c; }

/* ---------- Guardar com cópia da versão anterior (Histórico) ---------- */
async function guardarDoc(colecao, id, alterar, descricao) {
  const ref = fs.doc(db, colecao, id);
  const antes = await fs.getDoc(ref);
  const antigo = antes.exists() ? antes.data() : null;
  // Guarda sempre o estado anterior (null = ainda não tinha sido alterado no site)
  await fs.addDoc(fs.collection(db, "versoes"), { colecao, id, dados: antigo, descricao, por: utilizador.email || "", em: fs.serverTimestamp() });
  const novo = alterar(antigo ? limparMeta(antigo) : null);
  if (novo === null) { await fs.deleteDoc(ref); return null; }
  await fs.setDoc(ref, { ...novo, atualizadoPor: utilizador.email || "", atualizadoEm: fs.serverTimestamp() });
  return novo;
}
function erroAmigavel(e) {
  console.error(e);
  if (String(e && (e.code || e.message)).includes("permission")) return "Sem autorização para guardar. Confirme que esta conta está na lista do secretariado e que as regras do Firestore foram publicadas.";
  return "Não foi possível guardar (" + (e && (e.code || e.message) || "erro") + "). Verifique a ligação à internet e tente de novo.";
}

/* =====================================================================
   3. BARRA DO SECRETARIADO
   ===================================================================== */
let modoEdicao = false;
const alterados = new Set();

function mostrarBarra() {
  if ($("#ed-barra")) return;
  document.body.classList.add("ed-com-barra");
  const temTextos = $$("[data-editavel],[data-lista]").length > 0;
  const barra = el(`<div id="ed-barra" class="ed-ui" data-nao-traduzir role="region" aria-label="Barra do secretariado">
    <div class="ed-linha ed-normal">
      <button type="button" class="ed-recolher" data-acao="recolher" title="Esconder / mostrar a barra" aria-label="Esconder ou mostrar a barra">▾</button>
      <b class="ed-marca">Secretariado</b>
      ${temTextos ? '<button type="button" class="ed-b ed-principal" data-acao="editar">✎ Editar textos desta página</button>' : ""}
      ${caixaEquipa ? '<button type="button" class="ed-b" data-acao="equipa">Equipa</button>' : ""}
      ${caixaPanfletos ? '<button type="button" class="ed-b" data-acao="panfletos">Panfletos</button>' : ""}
      <button type="button" class="ed-b" data-acao="noticias">Notícias</button>
      <button type="button" class="ed-b" data-acao="contactos">Contactos e horário</button>
      <button type="button" class="ed-b" data-acao="acessos">Acessos</button>
      <button type="button" class="ed-b" data-acao="historico">Histórico</button>
      <button type="button" class="ed-b" data-acao="ajuda">Ajuda</button>
      <button type="button" class="ed-b ed-discreto" data-acao="sair">Sair</button>
    </div>
    <div class="ed-linha ed-edicao">
      <span class="ed-ferramentas"></span>
      <span class="ed-espaco"></span>
      <button type="button" class="ed-b" data-acao="repor" title="Volta a pôr o texto original deste bloco">Repor original</button>
      <button type="button" class="ed-b" data-acao="cancelar">Cancelar</button>
      <button type="button" class="ed-b ed-principal" data-acao="publicar">Publicar alterações</button>
    </div>
    <div class="ed-aviso" aria-live="polite"></div>
  </div>`);
  $(".ed-ferramentas", barra).append(criarFerramentas(() => document.activeElement && document.activeElement.closest("[contenteditable=true]")));
  barra.addEventListener("click", ev => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    const acoes = {
      recolher: () => { const r = barra.classList.toggle("recolhida"); sessionStorage.setItem("barraRecolhida", r ? "1" : ""); },
      editar: entrarEdicao, cancelar: cancelarEdicao, publicar: publicarTextos, repor: reporBloco,
      equipa: painelEquipa, panfletos: painelPanfletos, noticias: painelNoticias, contactos: painelContactos,
      historico: painelHistorico, ajuda: painelAjuda, acessos: painelAcessos,
      sair: async () => { if (await confirmar("Terminar a sessão do secretariado?")) { sessionStorage.removeItem("modoEdicao"); await fa.signOut(auth); location.reload(); } }
    };
    acoes[b.dataset.acao] && acoes[b.dataset.acao]();
  });
  if (sessionStorage.getItem("barraRecolhida") === "1") barra.classList.add("recolhida");
  document.body.append(barra);
  if (sessionStorage.getItem("modoEdicao") === "1" && temTextos) entrarEdicao();
}
function removerBarra() { $("#ed-barra")?.remove(); document.body.classList.remove("ed-com-barra"); }
function avisar(texto, tipo = "") {
  const a = $("#ed-barra .ed-aviso") || $("#sec-aviso");
  if (!a) return alert(texto);
  a.textContent = texto; a.className = "ed-aviso " + tipo;
  clearTimeout(avisar.t);
  if (tipo !== "erro") avisar.t = setTimeout(() => { a.textContent = ""; a.className = "ed-aviso"; }, 6000);
}

/* ---------- Ferramentas de formatação ---------- */
function criarFerramentas(alvo) {
  const f = el(`<span class="ed-formatar">
    <button type="button" data-cmd="bold" title="Negrito"><b>N</b></button>
    <button type="button" data-cmd="italic" title="Itálico"><i>I</i></button>
    <button type="button" data-cmd="h3" title="Subtítulo">Título</button>
    <button type="button" data-cmd="p" title="Texto normal">Texto</button>
    <button type="button" data-cmd="insertUnorderedList" title="Lista com pontos">• Lista</button>
    <button type="button" data-cmd="insertOrderedList" title="Lista numerada">1. Lista</button>
    <button type="button" data-cmd="link" title="Pôr ligação no texto selecionado">Ligação</button>
    <button type="button" data-cmd="unlink" title="Tirar ligação">Tirar ligação</button>
    <button type="button" data-cmd="removeFormat" title="Tirar negrito/itálico do texto selecionado">Limpar</button>
    <button type="button" data-cmd="undo" title="Desfazer">↶</button>
  </span>`);
  f.addEventListener("mousedown", ev => { if (ev.target.closest("button")) ev.preventDefault(); });
  f.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-cmd]");
    if (!b) return;
    const caixa = alvo();
    if (!caixa) return avisar("Clique primeiro dentro do texto que quer alterar.");
    const c = b.dataset.cmd;
    if (c === "h3" || c === "p") document.execCommand("formatBlock", false, c);
    else if (c === "link") {
      let url = prompt("Endereço da ligação (ex.: https://www.sns24.gov.pt, ou um e-mail, ou um telefone):", "https://");
      if (!url || url === "https://") return;
      url = url.trim();
      if (/^[^@\s]+@[^@\s]+$/.test(url)) url = "mailto:" + url;
      else if (/^\+?[\d\s]{9,}$/.test(url)) url = "tel:" + url.replace(/\s/g, "");
      else if (!/^(https?:|mailto:|tel:)/i.test(url) && !/^[\w-]+\.html/.test(url)) url = "https://" + url;
      if (window.getSelection().isCollapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(url.replace(/^(mailto:|tel:|https?:\/\/)/, ""))}</a>`);
      else document.execCommand("createLink", false, url);
    } else document.execCommand(c, false, null);
    caixa.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return f;
}
/* Colar sempre como texto simples (evita formatações estranhas do Word) */
function colarSimples(ev) {
  const t = ev.clipboardData && ev.clipboardData.getData("text/plain");
  if (t == null) return;
  ev.preventDefault();
  document.execCommand("insertText", false, t);
}

/* ---------- Edição dos textos da página ---------- */
async function entrarEdicao() {
  if (typeof LINGUA !== "undefined" && LINGUA !== "pt-PT") {
    sessionStorage.setItem("lingua", "pt-PT");
    sessionStorage.setItem("modoEdicao", "1");
    return location.reload();
  }
  modoEdicao = true;
  sessionStorage.setItem("modoEdicao", "1");
  document.body.classList.add("ed-ativo");
  $$("details").filter(d => d.querySelector("[data-editavel]")).forEach(d => { d.open = true; });
  for (const e of $$("[data-editavel]")) prepararEditavel(e);
  for (const l of $$("[data-lista]")) prepararLista(l);
  avisar("Modo de edição: clique num texto com contorno verde para o alterar. No fim, carregue em «Publicar alterações».");
}
function prepararEditavel(e) {
  e.contentEditable = "true";
  e.spellcheck = true;
  e.addEventListener("input", marcarAlterado);
  e.addEventListener("paste", colarSimples);
}
function marcarAlterado(ev) {
  const caixa = ev.target.closest("[data-editavel],[data-lista]");
  if (!caixa) return;
  alterados.add(chaveDe(caixa));
  atualizarBotaoPublicar();
}
function atualizarBotaoPublicar() {
  const b = $('#ed-barra [data-acao="publicar"]');
  if (b) b.textContent = alterados.size ? `Publicar alterações (${alterados.size})` : "Publicar alterações";
}
function controlosItem(item, lista) {
  item.querySelector(":scope > .ed-item")?.remove();
  const c = el(`<span class="ed-ui ed-item" contenteditable="false">
    <button type="button" data-m="-1" title="Subir">↑</button><button type="button" data-m="1" title="Descer">↓</button><button type="button" data-m="x" title="Apagar este item">✕</button></span>`);
  c.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    ev.preventDefault();
    if (b.dataset.m === "x") {
      if (!(await confirmar("Apagar este item?"))) return;
      item.remove();
    } else if (b.dataset.m === "-1" && item.previousElementSibling) item.previousElementSibling.before(item);
    else if (b.dataset.m === "1" && item.nextElementSibling) item.nextElementSibling.after(item);
    alterados.add(chaveDe(lista)); atualizarBotaoPublicar();
  });
  item.prepend(c);
}
function prepararLista(lista) {
  for (const item of [...lista.children]) { prepararEditavel(item); controlosItem(item, lista); }
  lista.addEventListener("input", marcarAlterado);
  const mais = el(`<button type="button" class="ed-ui ed-mais">+ Acrescentar item</button>`);
  mais.addEventListener("click", () => {
    const modelo = lista.lastElementChild;
    const novo = modelo ? modelo.cloneNode(true) : el("<div class='card'><p>Novo item</p></div>");
    novo.querySelector(":scope > .ed-item")?.remove();
    // Mantém a estrutura (título, ícone) e troca os textos por indicações
    const tit = novo.querySelector("h3");
    if (tit) tit.textContent = "Novo título";
    if (novo.querySelector("ul")) novo.querySelector("ul").innerHTML = "<li>Escreva aqui o texto.</li>";
    else if (novo.querySelector("div")) novo.querySelector("div").innerHTML = "<b>Novo título:</b> Escreva aqui o texto.";
    else if (novo.querySelector("p")) { novo.querySelectorAll("p").forEach((p, i) => { if (i) p.remove(); }); novo.querySelector("p").textContent = "Escreva aqui o texto."; }
    else if (!tit) novo.textContent = "Escreva aqui o texto.";
    lista.append(novo);
    prepararEditavel(novo);
    controlosItem(novo, lista);
    alterados.add(chaveDe(lista)); atualizarBotaoPublicar();
    novo.scrollIntoView({ block: "center" });
    novo.focus();
    // Seleciona o texto de exemplo, para ser substituído ao escrever
    const w = document.createTreeWalker(novo, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = w.nextNode())) if (t.nodeValue.includes("Escreva aqui")) {
      const r = document.createRange(), i = t.nodeValue.indexOf("Escreva aqui");
      r.setStart(t, i); r.setEnd(t, t.nodeValue.length);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      break;
    }
  });
  lista.after(mais);
}
function sairEdicao() {
  modoEdicao = false;
  sessionStorage.removeItem("modoEdicao");
  document.body.classList.remove("ed-ativo");
  $$(".ed-mais,.ed-item").forEach(x => x.remove());
  $$("[contenteditable]").forEach(x => x.removeAttribute("contenteditable"));
  alterados.clear(); atualizarBotaoPublicar();
}
async function cancelarEdicao() {
  if (alterados.size && !(await confirmar("Deitar fora as alterações que ainda não foram publicadas?"))) return;
  sairEdicao();
  aplicarBlocos((lerCache("pagina-" + PAGINA) || {}).blocos);
}
async function reporBloco() {
  const foco = document.activeElement && document.activeElement.closest("[data-editavel],[data-lista]")
    || (window.getSelection().anchorNode && window.getSelection().anchorNode.parentElement?.closest("[data-editavel],[data-lista]"));
  if (!foco) return avisar("Clique primeiro dentro do bloco de texto que quer repor.");
  if (!(await confirmar("Voltar a pôr o texto original deste bloco? (fica publicado quando carregar em «Publicar alterações»)"))) return;
  const k = chaveDe(foco);
  foco.innerHTML = ORIGINAL[k];
  if (foco.dataset.lista) { $$(".ed-mais", foco.parentElement).forEach(x => x.previousElementSibling === foco && x.remove()); prepararLista(foco); }
  foco.dataset.repor = "1";
  alterados.add(k); atualizarBotaoPublicar();
}
async function publicarTextos() {
  if (!alterados.size) return avisar("Ainda não alterou nenhum texto nesta página.");
  const mudancas = {};
  for (const e of $$("[data-editavel],[data-lista]")) {
    const k = chaveDe(e);
    if (!alterados.has(k)) continue;
    if (e.dataset.repor === "1") { mudancas[k] = null; delete e.dataset.repor; continue; }
    mudancas[k] = limparHtml(e.innerHTML);
  }
  const b = $('#ed-barra [data-acao="publicar"]');
  b.disabled = true; b.textContent = "A publicar…";
  try {
    const novo = await guardarDoc("conteudos", "pagina-" + PAGINA, antigo => {
      const blocos = { ...((antigo && antigo.blocos) || {}) };
      for (const [k, v] of Object.entries(mudancas)) { if (v === null) delete blocos[k]; else blocos[k] = v; }
      return { pagina: PAGINA, blocos };
    }, "Textos da página «" + (document.title.split(" · ")[0]) + "»");
    gravarCache("pagina-" + PAGINA, { blocos: novo.blocos });
    sairEdicao();
    aplicarBlocos(novo.blocos);
    avisar("Publicado! As alterações já estão visíveis no site para todos.", "ok");
  } catch (e) { avisar(erroAmigavel(e), "erro"); }
  b.disabled = false; atualizarBotaoPublicar();
}
window.addEventListener("beforeunload", ev => { if (modoEdicao && alterados.size) { ev.preventDefault(); ev.returnValue = ""; } });
document.addEventListener("click", ev => {
  if (modoEdicao && ev.target.closest("[contenteditable=true] a, [data-lista] a")) ev.preventDefault();
}, true);

/* =====================================================================
   4. PAINÉIS (janelas) DO SECRETARIADO
   ===================================================================== */
function abrirPainel(titulo, corpo, { largo = false } = {}) {
  fecharPainel();
  const fundo = el(`<div class="ed-ui ed-fundo" data-nao-traduzir><div class="ed-painel${largo ? " largo" : ""}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
    <div class="ed-painel-topo"><h2>${esc(titulo)}</h2><button type="button" class="ed-fechar" aria-label="Fechar">✕</button></div>
    <div class="ed-painel-corpo"></div></div></div>`);
  $(".ed-painel-corpo", fundo).append(corpo);
  $(".ed-fechar", fundo).addEventListener("click", fecharPainel);
  fundo.addEventListener("mousedown", ev => { if (ev.target === fundo) fecharPainel(); });
  document.body.append(fundo);
  document.body.classList.add("ed-painel-aberto");
  setTimeout(() => $("input,button:not(.ed-fechar),[contenteditable]", corpo)?.focus(), 30);
  return fundo;
}
function fecharPainel() { $(".ed-fundo")?.remove(); document.body.classList.remove("ed-painel-aberto"); }
document.addEventListener("keydown", ev => { if (ev.key === "Escape" && $(".ed-fundo") && !$(".ed-confirmar")) fecharPainel(); });

function confirmar(texto) {
  return new Promise(res => {
    const c = el(`<div class="ed-ui ed-fundo ed-confirmar" data-nao-traduzir><div class="ed-painel pequeno" role="alertdialog" aria-modal="true">
      <p>${esc(texto)}</p><div class="ed-acoes"><button type="button" class="ed-b" data-r="0">Não</button><button type="button" class="ed-b ed-principal" data-r="1">Sim</button></div></div></div>`);
    c.addEventListener("click", ev => { const b = ev.target.closest("[data-r]"); if (b) { c.remove(); res(b.dataset.r === "1"); } });
    document.body.append(c);
    $('[data-r="1"]', c).focus();
  });
}

/* ---------- Ler e reduzir imagens ---------- */
function reduzirImagem(ficheiro, { max = 1600, quadrado = false } = {}) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(ficheiro.type)) return rej(new Error("O ficheiro escolhido não é uma imagem."));
    const url = URL.createObjectURL(ficheiro);
    const im = new Image();
    im.onload = () => {
      let sx = 0, sy = 0, sw = im.width, sh = im.height;
      if (quadrado) { const l = Math.min(sw, sh); sx = (sw - l) / 2; sy = (sh - l) / 2.5; sw = sh = l; }
      const k = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement("canvas");
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.85, dados = c.toDataURL("image/jpeg", q);
      while (dados.length > 700000 && q > 0.35) { q -= 0.1; dados = c.toDataURL("image/jpeg", q); }
      if (dados.length > 900000) return rej(new Error("A imagem é demasiado grande."));
      res(dados);
    };
    im.onerror = () => rej(new Error("Não foi possível ler a imagem."));
    im.src = url;
  });
}
async function enviarImagem(ficheiro, opcoes) {
  const dados = await reduzirImagem(ficheiro, opcoes);
  const id = novoId();
  await fs.setDoc(fs.doc(db, "imagens", id), { dados, por: utilizador.email || "", em: fs.serverTimestamp() });
  imagensCache.set(id, Promise.resolve(dados));
  return "img:" + id;
}
function escolherFicheiro(aceitar) {
  return new Promise(res => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = aceitar;
    i.addEventListener("change", () => res(i.files[0] || null));
    i.click();
  });
}
async function enviarPdf(ficheiro, progresso) {
  if (ficheiro.type !== "application/pdf" && !/\.pdf$/i.test(ficheiro.name)) throw new Error("Escolha um ficheiro PDF.");
  if (ficheiro.size > 15 * 1024 * 1024) throw new Error("O PDF tem mais de 15 MB. Reduza-o (ex.: «Guardar como PDF reduzido») e tente de novo.");
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(ficheiro); });
  const id = novoId(), TAM = 700000, n = Math.ceil(b64.length / TAM);
  for (let i = 0; i < n; i++) {
    progresso && progresso(Math.round(i / n * 100));
    await fs.setDoc(fs.doc(db, "ficheiros", id, "partes", String(i)), { dados: b64.slice(i * TAM, (i + 1) * TAM) });
  }
  await fs.setDoc(fs.doc(db, "ficheiros", id), { nome: ficheiro.name, tipo: "application/pdf", tamanho: ficheiro.size, partes: n, por: utilizador.email || "", em: fs.serverTimestamp() });
  progresso && progresso(100);
  return "ficheiro:" + id;
}

/* ---------- Painel: Contactos e horário ---------- */
async function painelContactos() {
  const C = typeof CONFIG !== "undefined" ? CONFIG : {};
  let destinos = { emailPedidos: AUTH_CONFIG.emailPedidos, emailNotificacao: AUTH_CONFIG.emailNotificacao };
  try { const s = await fs.getDoc(fs.doc(db, "conteudos", "geral")); if (s.exists()) destinos = { ...destinos, ...Object.fromEntries(Object.entries(s.data()).filter(([k, v]) => k.startsWith("email") && v)) }; } catch (_) {}
  const f = el(`<form class="ed-form">
    <p class="ed-ajuda">Estes dados aparecem no topo e no fundo de todas as páginas e na página Contactos.</p>
    <label>Telefone<input name="telefone" required value="${esc(C.telefone)}"></label>
    <label>E-mail<input name="email" type="email" required value="${esc(C.email)}"></label>
    <label>Morada<input name="morada" required value="${esc(C.morada)}"></label>
    <label>Código postal e localidade<input name="codigoPostal" required value="${esc(C.codigoPostal)}"></label>
    <label>Horário (texto curto)<input name="horario" required value="${esc(C.horario)}"></label>
    <fieldset class="ed-grupo"><legend>E-mails que recebem os pedidos do site</legend>
      <p class="ed-ajuda">Não aparecem aos utentes. Use um e-mail institucional da USF.</p>
      <label>Pedidos de consulta e de renovação de medicação<input name="emailPedidos" type="email" required value="${esc(destinos.emailPedidos)}"></label>
      <label>Aviso de nova conta de utente<input name="emailNotificacao" type="email" required value="${esc(destinos.emailNotificacao)}"></label>
    </fieldset>
    <div class="ed-imagem-noticia"><span class="ed-capa larga"></span><span><b>Fotografia do edifício</b><br><small>Aparece no topo da página inicial. Use uma fotografia na horizontal.</small><br>
      <button type="button" class="ed-mini" data-a="img">Escolher fotografia</button> <button type="button" class="ed-mini" data-a="semimg">Sem fotografia</button></span></div>
    <div class="ed-acoes"><button type="button" class="ed-b" data-fechar>Cancelar</button><button class="ed-b ed-principal">Publicar</button></div>
    <p class="ed-msg"></p></form>`);
  $("[data-fechar]", f).onclick = fecharPainel;
  let foto = (lerCache("geral") || {}).fotoEdificio || "";
  const caixaFoto = $(".ed-capa", f);
  const desenhar = async () => { const u = await urlImagem(foto); caixaFoto.style.backgroundImage = u ? `url("${u}")` : ""; caixaFoto.textContent = u ? "" : "sem fotografia"; };
  desenhar();
  f.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a]");
    if (!b) return;
    if (b.dataset.a === "img") {
      const fich = await escolherFicheiro("image/*");
      if (!fich) return;
      b.textContent = "A enviar…";
      try { foto = await enviarImagem(fich, { max: 1800 }); } catch (e) { alert(e.message || erroAmigavel(e)); }
      b.textContent = "Escolher fotografia";
    } else foto = "";
    desenhar();
  });
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const g = Object.fromEntries(["telefone", "email", "morada", "codigoPostal", "horario"].map(k => [k, f[k].value.trim()]));
    g.fotoEdificio = foto;
    g.emailPedidos = f.emailPedidos.value.trim();
    g.emailNotificacao = f.emailNotificacao.value.trim();
    try {
      await guardarDoc("conteudos", "geral", () => g, "Contactos e horário");
      gravarCache("geral", g); aplicarGeral(g); fecharPainel();
      const capa = $(".capa[data-foto]");
      if (!foto && capa) { capa.style.backgroundImage = ""; capa.classList.remove("tem-foto"); }
      avisar("Contactos publicados.", "ok");
    } catch (e) { $(".ed-msg", f).textContent = erroAmigavel(e); }
  });
  abrirPainel("Contactos, horário e fotografia do edifício", f);
}

/* ---------- Painel: Equipa ---------- */
async function lerEquipaAtual() {
  try { const s = await fs.getDoc(fs.doc(db, "conteudos", "equipa")); if (s.exists()) return limparMeta(s.data()); } catch (_) {}
  return EQUIPA_BASE || { coordenacao: [], conselho: [], equipas: [], internos: [] };
}
function linhaPessoa(p, papel, removivel) {
  const l = el(`<div class="ed-pessoa">
    <span class="foto ed-foto" data-ref="${esc(p.foto || "")}">${esc(iniciaisDe(p.nome))}</span>
    <label>${esc(papel)}<input value="${esc(p.nome)}" placeholder="Ex.: Dr.ª Nome Apelido"></label>
    <span class="ed-pessoa-botoes">
      <button type="button" class="ed-mini" data-a="foto">Foto</button>
      <button type="button" class="ed-mini" data-a="semfoto" title="Tirar a fotografia">Sem foto</button>
      ${removivel ? '<button type="button" class="ed-mini" data-a="cima" title="Subir">↑</button><button type="button" class="ed-mini" data-a="baixo" title="Descer">↓</button><button type="button" class="ed-mini perigo" data-a="apagar">Apagar</button>' : ""}
    </span></div>`);
  l.dados = { ...p };
  const foto = $(".ed-foto", l);
  const desenhar = async () => {
    foto.style.backgroundImage = ""; foto.classList.remove("tem-foto");
    foto.textContent = iniciaisDe($("input", l).value);
    const url = await urlImagem(l.dados.foto);
    if (url) { foto.style.backgroundImage = `url("${url}")`; foto.classList.add("tem-foto"); foto.textContent = ""; }
  };
  desenhar();
  $("input", l).addEventListener("input", () => { l.dados.nome = $("input", l).value; if (!l.dados.foto) foto.textContent = iniciaisDe(l.dados.nome); });
  l.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a]");
    if (!b) return;
    if (b.dataset.a === "foto") {
      const fich = await escolherFicheiro("image/*");
      if (!fich) return;
      b.textContent = "A enviar…";
      try { l.dados.foto = await enviarImagem(fich, { max: 400, quadrado: true }); await desenhar(); }
      catch (e) { alert(e.message || erroAmigavel(e)); }
      b.textContent = "Foto";
    } else if (b.dataset.a === "semfoto") { l.dados.foto = ""; desenhar(); }
    else if (b.dataset.a === "apagar") { if (await confirmar("Apagar esta pessoa da lista?")) l.remove(); }
    else if (b.dataset.a === "cima" && l.previousElementSibling?.classList.contains("ed-pessoa")) l.previousElementSibling.before(l);
    else if (b.dataset.a === "baixo" && l.nextElementSibling?.classList.contains("ed-pessoa")) l.nextElementSibling.after(l);
  });
  return l;
}
function grupoPessoas(titulo, lista, papel) {
  const g = el(`<fieldset class="ed-grupo"><legend>${esc(titulo)}</legend><div class="ed-lista"></div><button type="button" class="ed-b ed-pequeno">+ Acrescentar pessoa</button></fieldset>`);
  const caixa = $(".ed-lista", g);
  lista.forEach(p => caixa.append(linhaPessoa(p, papel, true)));
  $("button.ed-pequeno", g).onclick = () => { const l = linhaPessoa({ nome: "", foto: "" }, papel, true); caixa.append(l); $("input", l).focus(); };
  g.ler = () => $$(".ed-pessoa", caixa).map(l => ({ nome: $("input", l).value.trim(), foto: l.dados.foto || "" })).filter(p => p.nome);
  return g;
}
function cartaoEquipa(t) {
  const c = el(`<div class="ed-equipa"><div class="ed-equipa-topo"><b>Equipa</b><span>
    <button type="button" class="ed-mini" data-a="cima">↑</button><button type="button" class="ed-mini" data-a="baixo">↓</button>
    <button type="button" class="ed-mini perigo" data-a="apagar">Apagar equipa</button></span></div></div>`);
  c.append(linhaPessoa(t.medico || {}, "Médico(a) de família", false), linhaPessoa(t.enfermeiro || {}, "Enfermeiro(a) de família", false), linhaPessoa(t.secretario || {}, "Secretário(a) clínico(a)", false));
  $(".ed-equipa-topo", c).addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a]");
    if (!b) return;
    if (b.dataset.a === "apagar") { if (await confirmar("Apagar esta equipa inteira?")) c.remove(); }
    else if (b.dataset.a === "cima" && c.previousElementSibling) c.previousElementSibling.before(c);
    else if (b.dataset.a === "baixo" && c.nextElementSibling) c.nextElementSibling.after(c);
  });
  c.ler = () => {
    const [m, e, s] = $$(".ed-pessoa", c).map(l => ({ nome: $("input", l).value.trim(), foto: l.dados.foto || "" }));
    return { medico: m, enfermeiro: e, secretario: s };
  };
  return c;
}
async function painelEquipa() {
  const eq = await lerEquipaAtual();
  const f = el(`<form class="ed-form"><p class="ed-ajuda">Altere nomes, acrescente ou retire pessoas e equipas, e ponha fotografias (de preferência tipo passe; o site corta-as em quadrado).
    A lista de médicos e enfermeiros dos formulários de pedidos e do perfil dos utentes passa também a usar estas equipas.</p></form>`);
  const gCoord = grupoPessoas("Coordenação", eq.coordenacao || [], "Nome");
  const gCons = grupoPessoas("Conselho Técnico", eq.conselho || [], "Nome");
  const gEq = el(`<fieldset class="ed-grupo"><legend>Equipas de Família</legend><div class="ed-equipas"></div><button type="button" class="ed-b ed-pequeno">+ Acrescentar equipa</button></fieldset>`);
  (eq.equipas || []).forEach(t => $(".ed-equipas", gEq).append(cartaoEquipa(t)));
  $("button.ed-pequeno", gEq).onclick = () => { const c = cartaoEquipa({}); $(".ed-equipas", gEq).append(c); $("input", c).focus(); };
  const gInt = grupoPessoas("Médicos Internos", eq.internos || [], "Nome");
  f.append(gCoord, gCons, gEq, gInt, el(`<div class="ed-acoes ed-fixas"><span class="ed-msg"></span><button type="button" class="ed-b" data-fechar>Cancelar</button><button class="ed-b ed-principal">Publicar equipa</button></div>`));
  $("[data-fechar]", f).onclick = fecharPainel;
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const novo = {
      coordenacao: gCoord.ler(), conselho: gCons.ler(), internos: gInt.ler(),
      equipas: $$(".ed-equipa", gEq).map(c => c.ler()).filter(t => t.medico.nome)
    };
    if (!novo.equipas.length) return ($(".ed-msg", f).textContent = "Tem de haver pelo menos uma equipa com médico(a).");
    try {
      await guardarDoc("conteudos", "equipa", () => novo, "Equipa (Quem Somos)");
      gravarCache("equipa", novo); aplicarEquipa(novo); fecharPainel();
      avisar("Equipa publicada.", "ok");
    } catch (e) { $(".ed-msg", f).textContent = erroAmigavel(e); }
  });
  abrirPainel("Equipa", f, { largo: true });
}

/* ---------- Painel: Panfletos ---------- */
async function lerPanfletosAtuais() {
  try { const s = await fs.getDoc(fs.doc(db, "conteudos", "panfletos")); if (s.exists()) return s.data().itens || []; } catch (_) {}
  return PANFLETOS_BASE || [];
}
function linhaPanfleto(p) {
  const l = el(`<div class="ed-panfleto">
    <span class="ed-capa"></span>
    <div class="ed-campos">
      <label>Título<input name="t" value="${esc(p.titulo)}" placeholder="Ex.: Higiene do Sono"></label>
      <label>Frase curta (opcional)<input name="s" value="${esc(p.subtitulo)}" placeholder="Ex.: Hábitos para dormir melhor"></label>
      <div class="ed-pdf"><span class="ed-pdf-nome"></span> <button type="button" class="ed-mini" data-a="pdf">Escolher PDF</button>
        <button type="button" class="ed-mini" data-a="capa">Imagem de capa</button><button type="button" class="ed-mini" data-a="semcapa">Sem imagem</button></div>
    </div>
    <span class="ed-pessoa-botoes"><button type="button" class="ed-mini" data-a="cima">↑</button><button type="button" class="ed-mini" data-a="baixo">↓</button><button type="button" class="ed-mini perigo" data-a="apagar">Apagar</button></span>
  </div>`);
  l.dados = { ...p };
  const capa = $(".ed-capa", l), nome = $(".ed-pdf-nome", l);
  const desenhar = async () => {
    nome.textContent = l.dados.pdf ? (l.dados.pdf.startsWith("ficheiro:") ? (l.dados.nomePdf || "PDF enviado") : l.dados.pdf) : "Sem PDF";
    nome.classList.toggle("falta", !l.dados.pdf);
    const url = await urlImagem(l.dados.imagem);
    capa.style.backgroundImage = url ? `url("${url}")` : "";
    capa.textContent = url ? "" : "sem imagem";
  };
  desenhar();
  l.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a]");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "pdf") {
      const fich = await escolherFicheiro("application/pdf");
      if (!fich) return;
      try { l.dados.pdf = await enviarPdf(fich, pc => { b.textContent = "A enviar… " + pc + "%"; }); l.dados.nomePdf = fich.name; }
      catch (e) { alert(e.message || erroAmigavel(e)); }
      b.textContent = "Escolher PDF"; desenhar();
    } else if (a === "capa") {
      const fich = await escolherFicheiro("image/*");
      if (!fich) return;
      b.textContent = "A enviar…";
      try { l.dados.imagem = await enviarImagem(fich, { max: 840 }); } catch (e) { alert(e.message || erroAmigavel(e)); }
      b.textContent = "Imagem de capa"; desenhar();
    } else if (a === "semcapa") { l.dados.imagem = ""; desenhar(); }
    else if (a === "apagar") { if (await confirmar("Apagar este panfleto do site?")) l.remove(); }
    else if (a === "cima" && l.previousElementSibling) l.previousElementSibling.before(l);
    else if (a === "baixo" && l.nextElementSibling) l.nextElementSibling.after(l);
  });
  l.ler = () => ({ titulo: $('[name="t"]', l).value.trim(), subtitulo: $('[name="s"]', l).value.trim(), pdf: l.dados.pdf || "", imagem: l.dados.imagem || "", ...(l.dados.nomePdf ? { nomePdf: l.dados.nomePdf } : {}) });
  return l;
}
async function painelPanfletos() {
  const itens = await lerPanfletosAtuais();
  const f = el(`<form class="ed-form"><p class="ed-ajuda">Panfletos da secção «Educação para a Saúde». Cada panfleto precisa de um título e de um PDF (até 15 MB).
    A imagem de capa é opcional: sem ela aparece um cartão verde com o título. Dica: uma fotografia ou captura da primeira página do panfleto fica muito bem como capa.</p>
    <div class="ed-panfletos"></div><button type="button" class="ed-b ed-pequeno" data-novo>+ Novo panfleto</button>
    <div class="ed-acoes ed-fixas"><span class="ed-msg"></span><button type="button" class="ed-b" data-fechar>Cancelar</button><button class="ed-b ed-principal">Publicar panfletos</button></div></form>`);
  const caixa = $(".ed-panfletos", f);
  itens.forEach(p => caixa.append(linhaPanfleto(p)));
  $("[data-novo]", f).onclick = () => { const l = linhaPanfleto({ titulo: "", subtitulo: "", pdf: "", imagem: "" }); caixa.append(l); $("input", l).focus(); l.scrollIntoView({ block: "center" }); };
  $("[data-fechar]", f).onclick = fecharPainel;
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const lista = $$(".ed-panfleto", caixa).map(l => l.ler());
    const mal = lista.findIndex(p => !p.titulo || !p.pdf);
    if (mal >= 0) return ($(".ed-msg", f).textContent = `O panfleto n.º ${mal + 1} precisa de título e de PDF.`);
    try {
      await guardarDoc("conteudos", "panfletos", () => ({ itens: lista }), "Panfletos (Educação para a Saúde)");
      gravarCache("panfletos", { itens: lista }); aplicarPanfletos(lista); fecharPainel();
      avisar("Panfletos publicados.", "ok");
    } catch (e) { $(".ed-msg", f).textContent = erroAmigavel(e); }
  });
  abrirPainel("Panfletos · Educação para a Saúde", f, { largo: true });
}

/* ---------- Painel: Notícias ---------- */
async function garantirNoticiasBase() {
  if (typeof NOTICIAS_BASE !== "undefined") return;
  await new Promise(res => { const s = document.createElement("script"); s.src = "noticias.js?v=" + (typeof VERSAO !== "undefined" ? VERSAO : "1"); s.onload = s.onerror = res; document.head.append(s); });
}
async function painelNoticias() {
  await garantirNoticiasBase();
  const lista = (await carregarNoticias()).filter(n => !n.apagada).sort((a, b) => b.data.localeCompare(a.data));
  const c = el(`<div class="ed-form"><div class="ed-acoes" style="justify-content:flex-start;margin-top:0"><button type="button" class="ed-b ed-principal" data-nova>+ Nova notícia</button></div>
    <ul class="ed-noticias">${lista.map(n => `<li data-id="${esc(n.id)}"><span><b>${esc(n.titulo)}</b><small>${esc(n.data)}</small></span>
      <span class="ed-pessoa-botoes"><a class="ed-mini" href="noticia.html?id=${encodeURIComponent(n.id)}">Ver</a><button type="button" class="ed-mini" data-a="editar">Editar</button><button type="button" class="ed-mini perigo" data-a="apagar">Apagar</button></span></li>`).join("") || "<li>Ainda não há notícias.</li>"}</ul></div>`);
  $("[data-nova]", c).onclick = () => editarNoticia(null);
  c.addEventListener("click", async ev => {
    const b = ev.target.closest("button[data-a]");
    if (!b) return;
    const n = lista.find(x => x.id === b.closest("li").dataset.id);
    if (b.dataset.a === "editar") return editarNoticia(n);
    if (!(await confirmar(`Apagar a notícia «${n.titulo}»? (pode ser reposta no Histórico)`))) return;
    try {
      await guardarDoc("noticias", n.id, () => (n._base ? { id: n.id, apagada: true } : null), "Notícia apagada: " + n.titulo);
      avisar("Notícia apagada.", "ok");
      if (temNoticias) aplicarNoticias(await carregarNoticias());
      painelNoticias();
    } catch (e) { alert(erroAmigavel(e)); }
  });
  abrirPainel("Notícias", c, { largo: true });
}
function corpoParaEditar(n) {
  if (typeof n.corpoHtml === "string") return n.corpoHtml;
  const texto = (n.texto || []).filter(b => !(b && (b.video || b.instagram)));
  return htmlCorpo({ ...n, texto, video: "" });
}
function editarNoticia(n) {
  const nova = !n;
  n = n || { titulo: "", data: hoje(), resumo: "", capa: "", imagem: "", video: "" };
  const instagram = (n.texto || []).find(b => b && b.instagram);
  const video = n.video || (instagram && instagram.instagram) || n.instagram || "";
  const f = el(`<form class="ed-form">
    <label>Título<input name="titulo" required value="${esc(n.titulo)}"></label>
    <div class="ed-duas"><label>Data<input name="data" type="date" required value="${esc(n.data)}"></label>
      <label>Vídeo (opcional) — ligação do YouTube ou do Instagram<input name="video" value="${esc(video)}" placeholder="https://www.youtube.com/watch?v=…"></label></div>
    <div class="ed-imagem-noticia"><span class="ed-capa larga"></span><span><b>Imagem da notícia</b><br><small>Aparece no cartão e no topo da notícia.</small><br>
      <button type="button" class="ed-mini" data-a="img">Escolher imagem</button> <button type="button" class="ed-mini" data-a="semimg">Sem imagem</button></span></div>
    <label>Texto da notícia</label>
    <div class="ed-ferr-noticia"></div>
    <div class="ed-texto-rico" contenteditable="true" spellcheck="true"></div>
    <div class="ed-acoes ed-fixas"><span class="ed-msg"></span><button type="button" class="ed-b" data-voltar>Voltar</button><button class="ed-b ed-principal">Publicar notícia</button></div></form>`);
  const corpo = $(".ed-texto-rico", f);
  corpo.innerHTML = nova ? "<p>Escreva aqui o texto da notícia.</p>" : corpoParaEditar(n);
  corpo.addEventListener("paste", colarSimples);
  $(".ed-ferr-noticia", f).append(criarFerramentas(() => corpo));
  let capa = n.capa || "", imagem = n.imagem || n.capa || "";
  const caixaCapa = $(".ed-capa", f);
  const desenhar = async () => { const u = await urlImagem(imagem); caixaCapa.style.backgroundImage = u ? `url("${u}")` : ""; caixaCapa.textContent = u ? "" : "sem imagem"; };
  desenhar();
  f.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a]");
    if (!b) return;
    if (b.dataset.a === "img") {
      const fich = await escolherFicheiro("image/*");
      if (!fich) return;
      b.textContent = "A enviar…";
      try { capa = imagem = await enviarImagem(fich, { max: 1600 }); } catch (e) { alert(e.message || erroAmigavel(e)); }
      b.textContent = "Escolher imagem"; desenhar();
    } else { capa = imagem = ""; desenhar(); }
  });
  $("[data-voltar]", f).onclick = painelNoticias;
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const id = n.id || (slug(f.titulo.value) || "noticia") + "-" + f.data.value;
    const dados = {
      id, titulo: f.titulo.value.trim(), data: f.data.value, resumo: n.resumo || "",
      capa, imagem, video: f.video.value.trim(), corpoHtml: limparHtml(corpo.innerHTML), apagada: false
    };
    try {
      await guardarDoc("noticias", id, () => dados, (nova ? "Notícia nova: " : "Notícia alterada: ") + dados.titulo);
      if (temNoticias) aplicarNoticias(await carregarNoticias());
      fecharPainel();
      avisar("Notícia publicada.", "ok");
    } catch (e) { $(".ed-msg", f).textContent = erroAmigavel(e); }
  });
  abrirPainel(nova ? "Nova notícia" : "Editar notícia", f, { largo: true });
}

/* ---------- Painel: Acessos (quem pode alterar o site) ---------- */
async function painelAcessos() {
  let lista = await lerListaEmails();
  const f = el(`<form class="ed-form">
    <p class="ed-ajuda">E-mails que podem entrar na Área reservada e alterar o site. A pessoa cria a sua palavra-passe em
    <b>usf-covelo.github.io/secretariado.html</b> → «Primeira vez? Criar conta» e confirma o e-mail na mensagem que recebe.</p>
    <ul class="ed-noticias"></ul>
    <div class="ed-duas"><label>Acrescentar e-mail<input name="novo" type="email" placeholder="nome.apelido@ulssjoao.min-saude.pt"></label></div>
    <div class="ed-acoes"><span class="ed-msg"></span><button type="button" class="ed-b" data-fechar>Fechar</button><button class="ed-b ed-principal">Acrescentar</button></div></form>`);
  const ul = $("ul", f);
  const desenhar = () => {
    ul.innerHTML = EMAILS_BASE.map(e => `<li><span><b>${esc(e)}</b><small>Acesso permanente (definido no código)</small></span></li>`).join("")
      + lista.filter(e => !EMAILS_BASE.includes(e)).map(e => `<li data-e="${esc(e)}"><span><b>${esc(e)}</b></span><span class="ed-pessoa-botoes"><button type="button" class="ed-mini perigo" data-a="tirar">Retirar acesso</button></span></li>`).join("");
  };
  const gravar = async (nova, descricao) => {
    await guardarDoc("acessos", "emails", () => ({ lista: nova }), descricao);
    lista = nova; desenhar();
  };
  desenhar();
  $("[data-fechar]", f).onclick = fecharPainel;
  ul.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-a=tirar]");
    if (!b) return;
    const e = b.closest("li").dataset.e;
    if (normalizar(utilizador.email) === e && !(await confirmar("Este é o seu próprio e-mail. Se o retirar, deixa de poder alterar o site. Continuar?"))) return;
    if (!(await confirmar(`Retirar o acesso de ${e}?`))) return;
    try { await gravar(lista.filter(x => x !== e), "Acesso retirado: " + e); } catch (er) { $(".ed-msg", f).textContent = erroAmigavel(er); }
  });
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const e = normalizar(f.novo.value);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return ($(".ed-msg", f).textContent = "Escreva um e-mail válido.");
    if (lista.includes(e) || EMAILS_BASE.includes(e)) return ($(".ed-msg", f).textContent = "Esse e-mail já tem acesso.");
    try { await gravar([...lista, e], "Acesso dado: " + e); f.novo.value = ""; $(".ed-msg", f).textContent = ""; avisar("Acesso dado a " + e + ".", "ok"); }
    catch (er) { $(".ed-msg", f).textContent = erroAmigavel(er); }
  });
  abrirPainel("Acessos do secretariado", f, { largo: true });
}

/* ---------- Painel: Histórico ---------- */
async function painelHistorico() {
  const c = el(`<div class="ed-form"><p class="ed-ajuda">Últimas alterações publicadas. «Repor» volta a pôr o conteúdo como estava <b>antes</b> dessa alteração.</p><ul class="ed-noticias"><li>A carregar…</li></ul></div>`);
  abrirPainel("Histórico de alterações", c, { largo: true });
  try {
    const q = fs.query(fs.collection(db, "versoes"), fs.orderBy("em", "desc"), fs.limit(40));
    const vs = (await fs.getDocs(q)).docs;
    $("ul", c).innerHTML = vs.map(v => {
      const d = v.data(), quando = d.em && d.em.toDate ? d.em.toDate().toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" }) : "";
      return `<li data-v="${v.id}"><span><b>${esc(d.descricao || d.colecao + "/" + d.id)}</b><small>${esc(quando)} · ${esc(d.por)}</small></span>
        <span class="ed-pessoa-botoes"><button type="button" class="ed-mini" data-a="repor">Repor</button></span></li>`;
    }).join("") || "<li>Ainda não há alterações registadas.</li>";
    c.addEventListener("click", async ev => {
      const b = ev.target.closest("[data-a=repor]");
      if (!b) return;
      const v = vs.find(x => x.id === b.closest("li").dataset.v).data();
      if (!(await confirmar("Repor o conteúdo como estava antes desta alteração?"))) return;
      try {
        await guardarDoc(v.colecao, v.id, () => (v.dados ? limparMeta(v.dados) : null), "Reposição: " + (v.descricao || v.id));
        if (v.colecao === "conteudos") gravarCache(v.id, null);
        location.reload();
      } catch (e) { alert(erroAmigavel(e)); }
    });
  } catch (e) { $("ul", c).innerHTML = `<li>${esc(erroAmigavel(e))}</li>`; }
}

/* ---------- Painel: Ajuda ---------- */
function painelAjuda() {
  abrirPainel("Como alterar o site", el(`<div class="ed-form ed-texto-ajuda">
    <h3>Textos das páginas</h3>
    <ol><li>Abra a página que quer alterar (pelo menu do site).</li>
      <li>Carregue em <b>✎ Editar textos desta página</b>. Os textos que se podem alterar ficam com contorno verde.</li>
      <li>Clique no texto e escreva, como num documento. Use os botões da barra em baixo para <b>negrito</b>, títulos, listas e ligações.</li>
      <li>Nas listas (compromissos, «O que não nos compete», ligações úteis) use <b>↑ ↓ ✕</b> para ordenar ou apagar e <b>+ Acrescentar item</b> para criar um novo.</li>
      <li>No fim carregue em <b>Publicar alterações</b>. Fica logo visível para todos.</li></ol>
    <h3>Equipa, panfletos, notícias e contactos</h3>
    <p>Use os botões <b>Equipa</b> (na página Quem Somos), <b>Panfletos</b> (na Área do Utente), <b>Notícias</b> e <b>Contactos e horário</b>. Cada um abre uma janela com um formulário; no fim carregue em <b>Publicar</b>.</p>
    <h3>Enganei-me</h3>
    <p>Antes de publicar: <b>Cancelar</b>. Depois de publicar: <b>Histórico</b> → <b>Repor</b> na alteração errada. Para voltar ao texto inicial de um bloco: clique nele e carregue em <b>Repor original</b>.</p>
    <h3>Línguas</h3>
    <p>As traduções (inglês, espanhol, francês e árabe) são automáticas para os textos originais. Um texto alterado aqui aparece em português nas outras línguas até a tradução ser acrescentada.</p>
  </div>`));
}

/* =====================================================================
   5. PÁGINA DO SECRETARIADO (secretariado.html)
   ===================================================================== */
let secretariadoIniciado = false;
function paginaSecretariado() {
  const entrar = $("#sec-entrar"), painel = $("#sec-painel"), semAcesso = $("#sec-sem-acesso");
  if (!entrar) return;
  const porConfirmar = !!utilizador && !editor && emailAutorizado;
  entrar.hidden = !!utilizador; painel.hidden = !editor;
  semAcesso.hidden = !utilizador || editor || porConfirmar;
  $("#sec-confirmar").hidden = !porConfirmar;
  if (porConfirmar) $("#sec-email-confirmar").textContent = utilizador.email || "";
  if (utilizador && !editor) { $("#sec-uid").textContent = utilizador.uid; $("#sec-email").textContent = utilizador.email || ""; }
  if (editor) $("#sec-quem").textContent = utilizador.email || "";
  if (secretariadoIniciado) return;
  secretariadoIniciado = true;
  const f = $("#form-secretariado");
  f.addEventListener("submit", async ev => {
    ev.preventDefault();
    const msg = $("#sec-msg");
    msg.textContent = "A entrar…"; msg.className = "msg";
    try {
      if (f.dataset.modo === "criar") {
        if (f.palavra.value.length < 8) throw { code: "curta" };
        if (f.palavra.value !== f.palavra2.value) throw { code: "diferentes" };
        const cred = await fa.createUserWithEmailAndPassword(auth, f.email.value.trim(), f.palavra.value);
        await fa.sendEmailVerification(cred.user).catch(() => {});
      } else await fa.signInWithEmailAndPassword(auth, f.email.value.trim(), f.palavra.value);
      msg.textContent = "";
    }
    catch (e) {
      const c = e.code || "";
      msg.textContent = c === "curta" ? "A palavra-passe tem de ter pelo menos 8 caracteres."
        : c === "diferentes" ? "As duas palavras-passe não são iguais."
        : /email-already-in-use/.test(c) ? "Já existe uma conta com este e-mail. Use «Entrar» (ou «Esqueceu-se da palavra-passe?»)."
        : /weak-password/.test(c) ? "Palavra-passe demasiado fraca. Use pelo menos 8 caracteres, com letras e números."
        : /invalid|wrong|not-found|credential/.test(c) ? "E-mail ou palavra-passe errados."
        : "Não foi possível continuar (" + (c || e.message) + ").";
      msg.className = "msg erro";
    }
  });
  $("#sec-criar").addEventListener("click", () => {
    const criar = f.dataset.modo !== "criar";
    f.dataset.modo = criar ? "criar" : "";
    $("#sec-palavra2").hidden = !criar;
    f.palavra2.required = criar;
    f.palavra.autocomplete = criar ? "new-password" : "current-password";
    $("button[type=submit]", f).textContent = criar ? "Criar conta" : "Entrar";
    $("#sec-criar").textContent = criar ? "Já tenho conta: entrar" : "Primeira vez? Criar conta";
    $("#sec-titulo-form").textContent = criar ? "Criar conta do secretariado" : "Secretariado da USF Covelo";
  });
  $("#sec-reenviar").addEventListener("click", async () => {
    try { await fa.sendEmailVerification(auth.currentUser); $("#sec-msg-confirmar").textContent = "Enviámos de novo. Veja também a pasta de spam / lixo."; }
    catch (e) { $("#sec-msg-confirmar").textContent = "Não foi possível enviar (" + (e.code || e.message) + "). Espere uns minutos e tente de novo."; }
  });
  $("#sec-ja-confirmei").addEventListener("click", async () => {
    try { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); } catch (_) {}
    utilizador = auth.currentUser;
    ({ editor, autorizado: emailAutorizado } = await verificarEditor(utilizador));
    if (editor) { paginaSecretariado(); mostrarBarra(); }
    else $("#sec-msg-confirmar").textContent = "O e-mail ainda não aparece como confirmado. Abra a ligação da mensagem que recebeu e carregue outra vez aqui.";
  });
  $("#sec-esqueci").addEventListener("click", async () => {
    const email = f.email.value.trim();
    const msg = $("#sec-msg");
    if (!email) { msg.textContent = "Escreva primeiro o seu e-mail."; msg.className = "msg erro"; return; }
    try { await fa.sendPasswordResetEmail(auth, email); msg.textContent = "Enviámos um e-mail para criar uma nova palavra-passe."; msg.className = "msg ok"; }
    catch (e) { msg.textContent = "Não foi possível enviar (" + (e.code || e.message) + ")."; msg.className = "msg erro"; }
  });
  document.addEventListener("click", ev => {
    const b = ev.target.closest("[data-sec]");
    if (!b) return;
    ({ noticias: painelNoticias, contactos: painelContactos, historico: painelHistorico, ajuda: painelAjuda, acessos: painelAcessos,
       sair: async () => { await fa.signOut(auth); location.reload(); } })[b.dataset.sec]?.();
  });
}

iniciar();
