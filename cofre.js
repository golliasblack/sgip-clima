// Cofre: login e dados privados sem servidor. O conteúdo fica criptografado no repositório (AES-256-GCM).
// Cada pessoa tem um par de chaves P-256; a parte privada é protegida pela senha (PBKDF2, 600 mil rodadas).
// A chave dos dados é embrulhada para a chave pública de cada pessoa, o que permite trocar a chave ao remover alguém.
const S = globalThis.crypto.subtle, te = new TextEncoder(), td = new TextDecoder(), RODADAS = 600000;
export const b64 = (b) => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
export const de64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n)), EC = { name: "ECDH", namedCurve: "P-256" };
export async function idDe(email) { const h = await S.digest("SHA-256", te.encode("bw|" + email.trim().toLowerCase())); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
const aes = (raw) => S.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
async function kek(senha, sal) { const k = await S.importKey("raw", te.encode(senha.normalize("NFC")), "PBKDF2", false, ["deriveKey"]); return S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: RODADAS }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); }
async function cifra(k, bytes) { const iv = rnd(12); return { iv: b64(iv), ct: b64(await S.encrypt({ name: "AES-GCM", iv }, k, bytes)) }; }
const abre = async (k, o) => new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: de64(o.iv) }, k, de64(o.ct)));
export async function cifrarJson(chave64, obj) { return { v: 1, ...await cifra(await aes(de64(chave64)), te.encode(JSON.stringify(obj))) }; }
export async function abrirJson(chave64, o) { return JSON.parse(td.decode(await abre(await aes(de64(chave64)), o))); }
async function embrulhar(pub64, chave64) {
  const e = await S.generateKey(EC, true, ["deriveKey"]), pub = await S.importKey("raw", de64(pub64), EC, false, []);
  const k = await S.deriveKey({ name: "ECDH", public: pub }, e.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { e: b64(await S.exportKey("raw", e.publicKey)), ...await cifra(k, de64(chave64)) };
}
export function senhaForte(s) { if (s.length < 12) return "Use pelo menos 12 caracteres."; if (new Set(s).size < 7) return "Varie mais os caracteres."; if (!/[a-z]/i.test(s) || !/[^a-z]/i.test(s)) return "Misture letras com números ou símbolos."; return ""; }
export function gerarSenha() { const A = "abcdefghjkmnpqrstuvwxyz23456789", v = []; while (v.length < 20) for (const x of rnd(32)) if (x < 248 && v.length < 20) v.push(A[x % 31]); return v.join("").replace(/(.{5})(?=.)/g, "$1-"); }
export const novaChave = () => b64(rnd(32));
export async function criarUsuario(email, senha, perfil, chave64) {
  const p = await S.generateKey(EC, true, ["deriveKey"]), sal = rnd(16), pub = b64(await S.exportKey("raw", p.publicKey));
  return [await idDe(email), { sal: b64(sal), pub, priv: await cifra(await kek(senha, sal), await S.exportKey("pkcs8", p.privateKey)), chave: await embrulhar(pub, chave64), perfil: await cifrarJson(chave64, perfil) }];
}
export async function entrar(acesso, email, senha) {
  const id = await idDe(email), u = acesso?.usuarios?.[id]; if (!u) { await kek(senha, rnd(16)); throw new Error("E-mail ou senha incorretos."); }
  const k = await kek(senha, de64(u.sal)); let der; try { der = await abre(k, u.priv); } catch { throw new Error("E-mail ou senha incorretos."); }
  const priv = await S.importKey("pkcs8", der, EC, false, ["deriveKey"]), pub = await S.importKey("raw", de64(u.chave.e), EC, false, []);
  const w = await S.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const chave = b64(await abre(w, u.chave)); return { id, chave, kek: k, perfil: await abrirJson(chave, u.perfil) };
}
/* Remove uma pessoa e troca a chave dos dados para todas as outras */
export async function remover(acesso, chaveAntiga, id) {
  const nova = novaChave(), usuarios = {};
  for (const [k, u] of Object.entries(acesso.usuarios)) if (k !== id) usuarios[k] = { ...u, chave: await embrulhar(u.pub, nova), perfil: await cifrarJson(nova, await abrirJson(chaveAntiga, u.perfil)) };
  return { acesso: { ...acesso, usuarios }, chave: nova };
}
/* O token do GitHub fica só neste navegador, protegido pela senha */
export const guardarToken = async (s, nome, t) => localStorage.setItem(nome, JSON.stringify(await cifra(s.kek, te.encode(t))));
export async function lerToken(s, nome) { try { return td.decode(await abre(s.kek, JSON.parse(localStorage.getItem(nome)))); } catch { return null; } }
/* Grava um ou mais arquivos em um único commit */
export async function gravar(repo, token, arquivos, msg) {
  const api = async (p, o = {}) => { const r = await fetch(`https://api.github.com/repos/${repo}/${p}`, { ...o, cache: "no-store", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" } }); if (!r.ok) throw new Error(r.status === 401 ? "Token do GitHub inválido ou vencido." : [403, 404].includes(r.status) ? "O token não tem permissão de escrita (Contents) neste repositório." : "GitHub respondeu " + r.status); return r.json(); };
  const ref = await api("git/ref/heads/main"), base = await api("git/commits/" + ref.object.sha);
  const tree = await api("git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree: Object.entries(arquivos).map(([path, o]) => ({ path, mode: "100644", type: "blob", content: JSON.stringify(o, null, 1) })) }) });
  const c = await api("git/commits", { method: "POST", body: JSON.stringify({ message: msg, tree: tree.sha, parents: [ref.object.sha] }) });
  await api("git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: c.sha }) });
}
export async function lerDoRepo(repo, token, path) {
  const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=main`, { cache: "no-store", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } });
  if (r.status === 404) return null; if (!r.ok) throw new Error("GitHub respondeu " + r.status); return r.json();
}
