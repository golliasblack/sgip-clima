// Área do master: linhas, falhas e câmeras guardadas no cofre criptografado do repositório.
import { REPO, MASTER } from "./dados.js"; import * as C from "./calculos.js"; import * as K from "./cofre.js";
import { est, esc, n, coord, num, avisar } from "./base.js";
const DADOS = `https://raw.githubusercontent.com/${REPO}/dados/`; let alvo = null, mudou = () => {}; export const aoMudar = (f) => { mudou = f; };

const NOVO = () => ({ linhas: [], eventos: [], cameras: [], config: { nivel: 2 } }), CT = "sgip:token", uid = () => crypto.randomUUID().slice(0, 8);
const lerLocal = async (f) => { const r = await fetch(`${f}?t=${Date.now()}`, { cache: "no-store" }); if (r.status === 404) return null; if (!r.ok) throw new Error("http " + r.status); return r.json(); };
async function lerPrivado() { try { const r = await fetch(DADOS + "privado.json?h=" + Math.floor(Date.now() / 3e5)); if (!r.ok) return; const p = await K.abrirJson(est.sessao.chave, await r.json()); est.priv = { modelo: p.modelo }; } catch { est.priv = null; } }
const erro = (f, m) => { f.querySelector(".erro").textContent = m; };
const ocupado = async (f, fn) => { const b = f.querySelector("[type=submit]"), t = b.textContent; b.disabled = true; b.textContent = "Aguarde…"; erro(f, ""); try { await fn(); } catch (e) { erro(f, e.message); } finally { b.disabled = false; b.textContent = t; } };
export async function telaMaster(M) {
  alvo = M; if (est.sessao) return painelConta();
  if (est.acesso === undefined) { M.innerHTML = "<p>Carregando…</p>"; try { est.acesso = await lerLocal("dados/acesso.json"); } catch { M.innerHTML = "<p>Não foi possível verificar os acessos. Tente de novo.</p>"; est.acesso = undefined; return; } }
  if (est.acesso) {
    M.innerHTML = `<form><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="senha" type="password" autocomplete="current-password" required></label><button class="cheio" type="submit">Entrar</button><p class="erro" role="alert"></p></form><p class="dica">Área só do administrador do site. Para usar o SGIP Clima ninguém precisa entrar aqui.</p>`;
    const f = M.querySelector("form"); f.onsubmit = (e) => { e.preventDefault(); ocupado(f, async () => { const s = await K.entrar(est.acesso, f.email.value, f.senha.value); await abrirSessao(s); }); };
  } else {
    M.innerHTML = `<h2>Primeiro acesso do master</h2><p class="dica">Escolha uma senha que você não use em nenhum outro lugar. Ela não é enviada a ninguém e não pode ser recuperada.</p><form><label>E-mail do master<input name="email" type="email" autocomplete="username" required></label><label>Nova senha<input name="senha" type="password" autocomplete="new-password" minlength="12" required></label><label>Repita a senha<input name="s2" type="password" autocomplete="new-password" required></label><label>Token do GitHub<input name="token" type="password" autocomplete="off" required></label><button class="cheio" type="submit">Criar acesso</button><p class="erro" role="alert"></p></form>${ajudaToken}`;
    const f = M.querySelector("form"); f.onsubmit = (e) => { e.preventDefault(); ocupado(f, async () => {
      if (await K.idDe(f.email.value) !== MASTER) throw new Error("Este e-mail não é o do master."); const ruim = K.senhaForte(f.senha.value); if (ruim) throw new Error(ruim); if (f.senha.value !== f.s2.value) throw new Error("As senhas não são iguais.");
      const tk = f.token.value.trim(); if (await K.lerDoRepo(REPO, tk, "dados/acesso.json")) { est.acesso = undefined; throw new Error("O acesso do master já foi criado. Recarregue a página em 1 minuto."); }
      const chave = K.novaChave(), [id, u] = await K.criarUsuario(f.email.value, f.senha.value, { nome: "Master", papel: "master", email: f.email.value.trim() }, chave), acesso = { v: 1, usuarios: { [id]: u } }, cofre = NOVO();
      await K.gravar(REPO, tk, { "dados/acesso.json": acesso, "dados/cofre.json": await K.cifrarJson(chave, cofre) }, "Primeiro acesso do master"); est.acesso = acesso; const s = await K.entrar(acesso, f.email.value, f.senha.value); await K.guardarToken(s, CT, tk); est.sessao = s; est.cofre = cofre; est.token = tk; entrou();
    }); };
  }
}
const ajudaToken = `<details><summary>Como criar o token</summary><ol class="passos"><li>Abra <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a>.</li><li>Em Repository access, escolha <b>Only select repositories</b> e marque <b>sgip-clima</b>.</li><li>Em Permissions, adicione <b>Contents</b> como <b>Read and write</b>.</li><li>Gere, copie e cole aqui. O token fica só neste navegador, protegido pela sua senha.</li></ol></details>`;
async function abrirSessao(s) {
  let c = null; est.token = s.perfil.papel === "master" ? await K.lerToken(s, CT) : null;
  if (est.token) try { const a = await K.lerDoRepo(REPO, est.token, "dados/acesso.json"); c = await K.lerDoRepo(REPO, est.token, "dados/cofre.json"); if (a) est.acesso = a; } catch { c = null; }
  try { est.cofre = await K.abrirJson(s.chave, c || await lerLocal("dados/cofre.json")); } catch { throw new Error("Os dados mudaram há pouco. Recarregue a página em 1 minuto."); } est.sessao = s; entrou();
}
async function entrou() { await lerPrivado(); painelConta(); mudou(); }
async function salvar(msg, extra = {}) {
  if (!est.token) throw new Error("Cole o token do GitHub em Segurança para poder salvar.");
  await K.gravar(REPO, est.token, { "dados/cofre.json": await K.cifrarJson(est.sessao.chave, est.cofre), ...extra }, msg); mudou();
}
async function painelConta() {
  const M = alvo, s = est.sessao, master = s.perfil.papel === "master", c = est.cofre, item = (t, sub, k, i) => `<li><span><b>${esc(t)}</b><small>${esc(sub)}</small></span>${master ? `<button type="button" class="tirar" data-del="${k}" data-i="${esc(i)}" aria-label="Remover ${esc(t)}">Remover</button>` : ""}</li>`;
  const nomeL = (id) => c.linhas.find((l) => l.id === id)?.nome || "Linha removida";
  const F = (id, t, corpo, b, ab) => `<details ${ab ? "open" : ""}><summary>${t}</summary><form data-f="${id}">${corpo}<button class="cheio" type="submit">${b}</button><p class="erro" role="alert"></p></form></details>`, I = (n, t, x = "") => `<label>${t}<input name="${n}" ${x}></label>`;
  M.innerHTML = `<div class="quem"><span><b>${esc(s.perfil.nome)}</b><small>${master ? "Master" : "Leitor"}</small></span><button type="button" data-sair>Sair</button></div>
    ${master && !est.token ? `<p class="alerta">Cole o token do GitHub em Segurança para poder salvar alterações.</p>` : ""}
    <h2>Linhas</h2><ul class="itens">${c.linhas.map((l) => item(l.nome, `${n(l.kv, l.kv % 1 ? 1 : 0)} kV, ${n(l.km, 1)} km`, "linhas", l.id)).join("") || "<li class='dica'>Nenhuma linha.</li>"}</ul>
    ${master ? F("linha", "Adicionar linha", I("nome", "Nome", "required maxlength=80") + `<div class="dois">${I("kv", "Tensão (kV)", "inputmode=decimal required")}${I("carga", "Carga máxima (MW)", "inputmode=decimal")}</div>` + I("a", "Início (latitude, longitude)", "required placeholder='-22.47, -44.45'") + I("b", "Fim (latitude, longitude)", "required") + `<details><summary>Dados elétricos (opcional)</summary><div class="dois">${I("km", "Extensão (km)", "inputmode=decimal")}${I("fp", "Fator de potência", "inputmode=decimal")}${I("scc", "Curto-circuito na origem (MVA)", "inputmode=decimal")}${I("falhas", "Falhas por 100 km/ano", "inputmode=decimal")}${I("r", "R a 20 °C (ohm/km)", "inputmode=decimal")}${I("x", "X (ohm/km)", "inputmode=decimal")}</div><p class="dica">Em branco, o site usa valores típicos da classe de tensão.</p></details>`, "Salvar linha") : ""}
    <h2>Falhas registradas</h2><p class="dica">É com elas que o modelo aprende. Registre também as que ocorreram sem mau tempo.</p><ul class="itens">${[...c.eventos].sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 15).map((e) => item(nomeL(e.linha), `${e.quando.slice(8, 10)}/${e.quando.slice(5, 7)}/${e.quando.slice(0, 4)} ${e.quando.slice(11, 16)}, ${e.tipo}${e.causa ? ", " + e.causa : ""}`, "eventos", e.id)).join("") || "<li class='dica'>Nenhuma falha.</li>"}</ul>
    ${master && c.linhas.length ? F("evento", "Registrar falha", `<label>Linha<select name="linha">${c.linhas.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join("")}</select></label><label>Tipo<select name="tipo"><option>desligamento</option><option>afundamento</option><option>subtensão</option></select></label>` + I("quando", "Data e hora", "type=datetime-local required") + I("causa", "Causa (opcional)", "maxlength=120"), "Salvar falha") : ""}
    <h2>Câmeras</h2><ul class="itens">${c.cameras.map((x) => item(x.nome, new URL(x.url).hostname, "cameras", x.id)).join("") || "<li class='dica'>Nenhuma câmera.</li>"}</ul>
    ${master ? F("camera", "Adicionar câmera", I("nome", "Nome", "required maxlength=80") + I("url", "Endereço (https)", "type=url required placeholder='https://'") + I("a", "Posição (latitude, longitude)", "required") + "<p class='dica'>Cadastre só câmeras públicas ou que você tem autorização para usar.</p>", "Salvar câmera") : ""}
    ${master ? `<h2>Alertas das linhas</h2>${F("nivel", "Quando avisar", `<label>Nível mínimo<select name="nivel">${[1, 2, 3].map((i) => `<option value="${i}" ${c.config.nivel === i ? "selected" : ""}>${C.NIVEIS[i]}</option>`).join("")}</select></label>`, "Salvar")}<p class="dica">O Telegram e os outros canais são ligados nos segredos do repositório. <a target="_blank" rel="noopener" href="https://github.com/${REPO}#alertas">Ver o passo a passo</a>.</p>
    <h2>Segurança</h2>${F("token", "Token do GitHub", I("token", "Novo token", "type=password autocomplete=off required") + ajudaToken, "Guardar token")}<details><summary>Chave para o robô</summary><p class="dica">Cole em <a target="_blank" rel="noopener" href="https://github.com/${REPO}/settings/secrets/actions/new">novo segredo do repositório</a> com o nome <b>COFRE_CHAVE</b>. Quem tem esta chave lê os dados privados.</p><button type="button" class="cheio" data-chave>Copiar chave</button></details>` : ""}`;
  M.querySelector("[data-sair]").onclick = () => location.reload();
  const ck = M.querySelector("[data-chave]"); if (ck) ck.onclick = async () => { await navigator.clipboard.writeText(s.chave); ck.textContent = "Copiada"; };
  const A = {
    linha: async (f) => { const a = coord(f.a.value), b = coord(f.b.value), l = { id: uid(), nome: f.nome.value.trim(), kv: num(f, "kv", 1, 1000), carga: num(f, "carga", 0, 10000, true) ?? 0, lat1: a[0], lon1: a[1], lat2: b[0], lon2: b[1], km: num(f, "km", .1, 600, true) ?? +Math.max(.1, C.distKm(a, b) * 1.1).toFixed(1) }; for (const [k, i, x] of [["fp", .5, 1], ["scc", 1, 100000], ["falhas", .01, 200], ["r", .001, 5], ["x", .01, 2]]) { const v = num(f, k, i, x, true); if (v !== undefined) l[k] = v; } if (l.km > 600) throw new Error("O limite é 600 km por linha."); c.linhas.push(l); try { await salvar("Atualiza cofre"); } catch (e) { c.linhas.pop(); throw e; } },
    evento: async (f) => { const q = f.quando.value; if (new Date(q) > new Date()) throw new Error("A data está no futuro."); c.eventos.push({ id: uid(), linha: f.linha.value, tipo: f.tipo.value, quando: q, causa: f.causa.value.trim() }); try { await salvar("Atualiza cofre"); } catch (e) { c.eventos.pop(); throw e; } },
    camera: async (f) => { const u = new URL(f.url.value); if (u.protocol !== "https:") throw new Error("O endereço precisa começar com https."); if (u.username || u.password) throw new Error("Não use endereço com usuário e senha."); const a = coord(f.a.value); c.cameras.push({ id: uid(), nome: f.nome.value.trim(), url: u.href, lat: a[0], lon: a[1] }); try { await salvar("Atualiza cofre"); } catch (e) { c.cameras.pop(); throw e; } },
    nivel: async (f) => { const v = c.config.nivel; c.config.nivel = +f.nivel.value; try { await salvar("Atualiza cofre"); } catch (e) { c.config.nivel = v; throw e; } },
    token: async (f) => { const t = f.token.value.trim(); await K.lerDoRepo(REPO, t, "dados/acesso.json"); await K.guardarToken(s, CT, t); est.token = t; }
  };
  M.querySelectorAll("form[data-f]").forEach((f) => { f.onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); ocupado(f, async () => { if (!await A[f.dataset.f](f)) await painelConta(); }); }; });
  M.querySelectorAll("[data-del]").forEach((b) => { b.onclick = async () => {
    if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "Confirmar?"; setTimeout(() => { if (b.isConnected && !b.disabled) { b.dataset.ok = ""; b.textContent = "Remover"; } }, 4000); return; } b.disabled = true; b.textContent = "Removendo…"; const k = b.dataset.del, i = b.dataset.i;
    try { { const v = c[k], ev = c.eventos; c[k] = v.filter((x) => x.id !== i); if (k === "linhas") c.eventos = c.eventos.filter((e) => e.linha !== i); try { await salvar("Atualiza cofre"); } catch (e) { c[k] = v; c.eventos = ev; throw e; } await painelConta(); }
    } catch (e) { b.disabled = false; b.textContent = "Remover"; avisar(e.message); } }; });
}
