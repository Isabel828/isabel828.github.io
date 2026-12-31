# Comunicador: pedir ajuda com um toque

Aplicativo de celular para quem está de cama ou se recuperando de uma cirurgia. Um toque num botão (água, remédio, dor, banheiro, mudar de posição, ajuda urgente) e o celular de quem cuida recebe o pedido pelo [ntfy](https://ntfy.sh), mesmo em outro cômodo. Quem cuida responde "Estou indo" no próprio aviso, e a resposta aparece na tela da pessoa.

É a versão em aplicativo do [Comunicador Assistivo com BitDogLab](https://github.com/Isabel828/comunicador-assistivo-bitdoglab): mesma lógica de pedidos e de prioridade, sem precisar da placa.

## Como funciona

Na primeira tela, cada aparelho escolhe o seu papel: **Pedir ajuda** (quem está de cama) ou **Atender os pedidos** (quem cuida).

- Na primeira vez, informa o nome de quem vai usar. O app cria um canal com nome difícil de adivinhar e um convite para mandar pelo WhatsApp a quem cuida.
- Também pede o nome e o WhatsApp de quem vai receber os pedidos: o convite vai direto para essa pessoa, e a tela ganha os botões "Ligar" e "WhatsApp" (com o último pedido já escrito), para quando a internet ou o aviso falharem.
- Quem cuida abre o link do convite e o comunicador entra no modo de atender: os pedidos aparecem na hora, com som, e um toque responde "Estou indo" ou "Em 5 minutos". Para receber com o celular bloqueado, assina o mesmo canal no app ntfy.
- O pedido só aparece como "entregue" quando o ntfy confirma que recebeu.
- Cada pedido tem uma prioridade: ajuda urgente (5) pode tocar mesmo no silencioso; dor, remédio e banheiro (4) chegam com destaque; "Estou bem" (2) chega sem som.
- Sem internet, o próprio aparelho toca um som forte para chamar quem estiver perto. O botão "Chamar com som" faz isso a qualquer momento.
- O histórico mostra o que foi pedido e quando, com um resumo de 24 horas para a equipe de saúde.
- Dá para esconder botões e criar outros (por exemplo, "Ligar a TV"), falar o pedido em voz alta e manter a tela acesa.

## Privacidade

O nome, os ajustes e o histórico ficam só no aparelho. Cada pedido vai pelo ntfy apenas para quem assinou o canal; o app não tem servidor próprio.

## Tecnologias

HTML, CSS e JavaScript sem bibliotecas, PWA (funciona como app instalado), ntfy para os avisos e a resposta (Server-Sent Events), Web Audio, Vibration, Speech Synthesis e Wake Lock. Testes automatizados em Node (lógica) e Playwright com axe-core (fluxo completo e acessibilidade, temas claro e escuro).

Autora: Isabel Conceição Sousa
