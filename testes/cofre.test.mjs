import test from "node:test"; import assert from "node:assert/strict"; import * as K from "../cofre.js";
test("login, senha errada, segundo usuário e remoção com troca de chave", async () => {
  const chave = K.novaChave(), a = { v: 1, usuarios: Object.fromEntries([await K.criarUsuario("A@x.com", "frase bem longa 1", { nome: "A", papel: "master" }, chave), await K.criarUsuario("b@x.com", "outra frase longa 2", { nome: "B", papel: "leitor" }, chave)]) };
  const cofre = await K.cifrarJson(chave, { linhas: [1] });
  const s = await K.entrar(a, " a@X.com ", "frase bem longa 1"); assert.equal(s.perfil.papel, "master"); assert.deepEqual(await K.abrirJson(s.chave, cofre), { linhas: [1] });
  await assert.rejects(K.entrar(a, "a@x.com", "errada")); await assert.rejects(K.entrar(a, "z@x.com", "errada"));
  assert.ok(!JSON.stringify(a).includes("x.com"));
  const r = await K.remover(a, chave, await K.idDe("b@x.com")), novo = await K.cifrarJson(r.chave, { ok: 1 });
  await assert.rejects(K.entrar(r.acesso, "b@x.com", "outra frase longa 2")); await assert.rejects(K.abrirJson(chave, novo));
  assert.deepEqual(await K.abrirJson((await K.entrar(r.acesso, "a@x.com", "frase bem longa 1")).chave, novo), { ok: 1 });
});
test("senha gerada é forte", () => { assert.equal(K.senhaForte(K.gerarSenha()), ""); assert.notEqual(K.senhaForte("curta1"), ""); });
