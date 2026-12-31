# Intermediário de envio (Google Apps Script)

O ntfy.sh recusa avisos enviados de dentro de sites (responde `403 blocked`), mas aceita os enviados por servidores. Este script, publicado uma vez numa conta Google, recebe o pedido do comunicador e repassa ao ntfy.

## Publicar

1. Abra [script.google.com](https://script.google.com) e crie um **Novo projeto**.
2. Apague o código de exemplo e cole o conteúdo de `Codigo.gs`. Salve.
3. Toque em **Implantar**, **Nova implantação**, escolha o tipo **App da Web**.
4. Em "Executar como", deixe **Eu**. Em "Quem pode acessar", escolha **Qualquer pessoa**. Toque em **Implantar**.
5. Autorize o acesso com a sua conta. Se aparecer "o Google não verificou este app", toque em **Avançado** e depois em **Acessar** (o app é o seu próprio script).
6. Copie o endereço do **App da Web** (termina em `/exec`) e coloque na constante `RELAY` de `pedidos.js`.

O script só aceita canais no formato do comunicador, mensagens curtas e até 30 pedidos por canal a cada 10 minutos. Ele não guarda nada.
