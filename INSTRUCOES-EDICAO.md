# Modo de edição do secretariado — como pôr a funcionar

O secretariado altera o site **dentro do próprio site**, sem código: textos das páginas, equipa e fotografias, panfletos, notícias, contactos, horário, fotografia do edifício e e-mails que recebem os pedidos. Tudo o que publicam fica logo visível para todos.

Entrada: **https://usf-covelo.github.io/secretariado.html** (também há a ligação «Área reservada» no fundo de todas as páginas).

---

## 1. Publicar as regras novas do Firestore (obrigatório, uma vez)

1. Consola do Firebase → **Firestore Database** → separador **Regras**.
2. Apague tudo e cole o conteúdo do ficheiro `firestore.rules`.
3. Carregue em **Publicar**.

Sem este passo, o secretariado vê a mensagem «Sem autorização para guardar».

## 2. Criar a conta de cada pessoa do secretariado

**a) Criar a conta (e-mail e palavra-passe)**

1. Consola do Firebase → **Authentication** → **Users** → **Add user**.
2. Escreva o e-mail da pessoa e uma palavra-passe provisória → **Add user**.
3. Copie o **User UID** que aparece na lista (ex.: `aB3dE5fG7h…`).

**b) Dar-lhe acesso ao modo de edição**

1. Consola do Firebase → **Firestore Database** → **Dados**.
2. Se ainda não existir a coleção `editores`: **Iniciar coleção** → ID da coleção: `editores`.
3. **ID do documento:** cole o **User UID** (exatamente igual).
4. Acrescente um campo: `nome` (string) → nome da pessoa (ex.: `Júlia Silva`). → **Guardar**.

**Atalho:** se a pessoa entrar em `secretariado.html` antes de ter acesso, a página mostra-lhe o UID para enviar a quem gere o site.

**c) Primeira entrada**

A pessoa entra em `secretariado.html` e carrega em «Esqueceu-se da palavra-passe?» para escolher a sua própria palavra-passe.

**Retirar acesso:** apague o documento dessa pessoa em `editores` (e, se quiser, a conta em Authentication).

## 3. O que o secretariado pode alterar

| Onde | Como |
|---|---|
| Textos de qualquer página (boas-vindas, aviso de encerramento, consultas, «O que não nos compete», marcação, horários, direitos e deveres, compromissos, missão e valores, carta de qualidade, informações úteis) | Abrir a página → **✎ Editar textos desta página** → escrever → **Publicar alterações** |
| Equipa (coordenação, conselho técnico, equipas de família, internos, fotografias) | Quem Somos → botão **Equipa** |
| Panfletos de Educação para a Saúde (PDF até 15 MB, capa opcional) | Área do Utente → botão **Panfletos** |
| Notícias (texto, imagem, vídeo do YouTube ou Instagram) | Botão **Notícias** (em qualquer página) |
| Telefone, e-mail, morada, horário, fotografia do edifício, e-mails que recebem os pedidos | Botão **Contactos e horário** |
| Desfazer uma alteração já publicada | Botão **Histórico** → **Repor** |

A lista de médicos e enfermeiros dos formulários (marcação, renovação e perfil) passa a ser a da página Quem Somos.

## 4. Notas

- **Traduções:** os textos alterados no site aparecem em português nas outras línguas até a tradução ser acrescentada aos ficheiros `lingua-*.js`.
- **Custos:** tudo cabe no plano gratuito do Firebase (Spark). Imagens e PDF ficam guardados no Firestore (não é preciso o Storage, que exige o plano Blaze).
- **Fotografias da equipa:** só com autorização escrita de cada profissional (RGPD).
- **Ficheiros do site:** alterar código continua a ser feito no GitHub; o secretariado não precisa de lá ir.
