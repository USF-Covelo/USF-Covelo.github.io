# Modo de edição do secretariado — como pôr a funcionar

O secretariado altera o site **dentro do próprio site**, sem código: textos das páginas, equipa e fotografias, panfletos, notícias, contactos, horário, fotografia do edifício e e-mails que recebem os pedidos. Tudo o que publicam fica logo visível para todos.

Entrada: **https://usf-covelo.github.io/secretariado.html** (também há a ligação «Área reservada» no fundo de todas as páginas).

---

## 1. Publicar as regras novas do Firestore (obrigatório, uma vez)

1. Consola do Firebase → **Firestore Database** → separador **Regras**.
2. Apague tudo e cole o conteúdo do ficheiro `firestore.rules`.
3. Carregue em **Publicar**.

Sem este passo, o secretariado vê a mensagem «Sem autorização para guardar».

## 2. Dar acesso a uma pessoa do secretariado

O acesso é dado pelo e-mail. O e-mail **rui.lima@ulssjoao.min-saude.pt** já tem acesso no código.

**Para acrescentar outra pessoa:**

1. Alguém que já tenha acesso abre a Área reservada.
2. Carrega em **Acessos**.
3. Escreve o e-mail da pessoa e carrega em **Acrescentar**.

**Primeira entrada da pessoa:**

1. Abre `https://usf-covelo.github.io/secretariado.html`.
2. Carrega em **«Primeira vez? Criar conta»**.
3. Escreve o e-mail e escolhe uma palavra-passe.
4. Recebe uma mensagem de confirmação e abre a ligação que vem nela. Se não a encontrar, deve ver também a pasta de spam.
5. Volta à página e carrega em **«Já confirmei»**.

Se a pessoa já tiver conta com esse e-mail, entra normalmente. Se não souber a palavra-passe, usa «Esqueceu-se da palavra-passe?».

**Retirar acesso:** Área reservada → **Acessos** → **Retirar acesso**.

**Método antigo:** quem tiver um documento com o seu UID na coleção `editores` do Firestore também tem acesso.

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
