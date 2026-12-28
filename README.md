# VozAlta

Karaokê em português para uma festa com uma tela central e vários celulares.

## Rodar no computador

Use Node.js 22.x a partir da versão 22.14 e pnpm 10.20.0. Na pasta do projeto, rode `pnpm install` e depois `pnpm start`. Abra http://127.0.0.1:3000. Para conferir as regras da fila, rode `pnpm test`.

Sem GOOGLE_CLIENT_ID, o app aceita perfis por nome apenas na interface de rede local 127.0.0.1. Os grupos de exemplo usam a senha **1234**. Crie seu próprio grupo para testar como anfitrião e abra o convite em uma janela anônima para simular um convidado. Sem chave do YouTube, a demonstração gera um resultado fictício para cada busca. Use Pular para avançar. Os dados de teste ficam em demo.db, separados de karaoke.db.

## Configurar para uma festa

1. Copie .env.example para .env. Mantenha esse arquivo privado.
2. No [Google Cloud](https://console.cloud.google.com/), configure a tela de consentimento, crie um cliente OAuth do tipo aplicativo da Web e cadastre a origem JavaScript exata, incluindo porta se houver. Para desenvolvimento use http://localhost:3000 e abra essa mesma URL. Para os convidados use uma origem HTTPS. Copie o ID para GOOGLE_CLIENT_ID. Se o projeto estiver em testes, autorize as contas dos convidados ou ajuste o público antes da festa.
3. Ative YouTube Data API v3, crie uma chave restrita a essa API e coloque em YOUTUBE_API_KEY. A chave é usada apenas no servidor. Confira a cota disponível antes da festa.
4. Reinicie o servidor. Para acesso externo, use uma instância Node com armazenamento persistente e proxy HTTPS que preserve o cabeçalho Host. Se o proxy estiver na mesma máquina, mantenha HOST=127.0.0.1. Em contêiner, configure HOST=0.0.0.0 e monte um volume persistente para o banco. Defina NODE_ENV=production para bloquear a inicialização sem Google. Não exponha a pasta do projeto como site estático.
5. Abra o endereço HTTPS no computador ligado à TV e ao som. Entre com Google, crie o grupo e envie o link de convite e a senha aos convidados. No grupo, clique em **Telão** e abra o link privado na TV. Evite deixar dois players abertos no mesmo grupo. Se o navegador bloquear a reprodução automática, clique no player. Vídeos indisponíveis podem ser pulados.

Os nomes dos grupos, nomes e fotos dos anfitriões e contagens ficam visíveis para usuários autenticados. A senha protege o acesso à fila. O anfitrião pode adicionar músicas sem limite. Cada convidado pode ter duas músicas por grupo, contando a que está no palco. O vídeo só toca no telão, depois de uma contagem de 10 segundos com o nome da música e de quem fez o pedido. O link privado permite ver o pedido atual e informar o término do vídeo. Compartilhe apenas com a TV. Ao encerrar o grupo o link perde a validade. A fila é consultada a cada 2,5 segundos. Encerrar um grupo apaga a fila e os vínculos de participação. As contas permanecem no banco.

## Referências

- [Validação do login Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
- [Busca no YouTube](https://developers.google.com/youtube/v3/docs/search/list)
- [Player incorporado](https://developers.google.com/youtube/iframe_api_reference)

[Prévia no computador](1320.png) · [Prévia no celular](390.png)



## Publicar com HTTPS no Railway

1. No [Railway](https://railway.com/dashboard), crie um projeto a partir do repositório GitHub `michel-eckhardt/vozalta`. Selecione a branch `main` e mantenha uma única réplica do serviço. O arquivo `railway.json` configura Railpack, o comando de início e a verificação em `/health`.
2. Adicione um [volume persistente](https://docs.railway.com/volumes) ao serviço do app com ponto de montagem `/data`. O VozAlta usa `RAILWAY_VOLUME_MOUNT_PATH` para criar `/data/karaoke.db`. A instalação começa vazia e não copia o banco do computador.
3. Em **Variables**, cadastre `GOOGLE_CLIENT_ID` e `YOUTUBE_API_KEY` como variáveis privadas. Não envie o arquivo .env. Deixe o Railway fornecer a porta, o domínio e o caminho do volume.
4. Em **Settings → Networking → Public Networking**, clique em **Generate Domain** e aplique as mudanças. Se o deploy inicial começou antes dessas configurações, refaça o deploy. A inicialização exige as duas credenciais, o domínio e o volume.
5. No [cliente OAuth do Google](https://console.cloud.google.com/auth/clients), adicione a origem HTTPS exata do serviço em **Origens JavaScript autorizadas**, sem caminho, barra final ou fragmento. Mantenha localhost para testes. Verifique se as contas dos convidados podem acessar o aplicativo.
6. Abra o site publicado, faça login, crie um grupo e abra o telão. Teste o QR Code pelo celular com o Wi-Fi desligado. O convite usa o domínio HTTPS e o identificador do grupo. O convidado faz login com Google e digita a senha separadamente.

O Railway fornece [as variáveis de ambiente do serviço](https://docs.railway.com/variables/reference). Para usar um domínio próprio, configure também `PUBLIC_URL` com a origem HTTPS e autorize essa origem no Google. Antes da festa, confira o consumo de recursos do plano e a cota do YouTube.

## Alternativa com HTTPS no Render

1. Envie os arquivos do pacote para a raiz de um repositório GitHub privado. Não inclua .env, arquivos .db, .dat ou node_modules.
2. No [Render](https://dashboard.render.com/), escolha New → Blueprint e conecte o repositório. O render.yaml propõe um serviço Starter pago com 1 GB de disco. Confira os valores antes de confirmar.
3. Preencha GOOGLE_CLIENT_ID e YOUTUBE_API_KEY nos campos privados do Render. O serviço usa RENDER_EXTERNAL_URL automaticamente. Para domínio próprio, configure PUBLIC_URL com a origem HTTPS. Não copie HOST, TV_HOST ou PORT do .env local.
4. No [cliente OAuth do Google](https://console.cloud.google.com/auth/clients), adicione a origem HTTPS do serviço em Origens JavaScript autorizadas. Use apenas a origem, sem barra final, caminho ou #. Mantenha localhost para testes e confira em Público-alvo se contas externas da festa podem entrar.
5. Abra o app publicado, entre com Google, crie um grupo e abra o link do telão nesse mesmo serviço. A instalação começa com banco vazio. A cópia no computador é independente.
6. Teste o QR Code de um celular em 4G ou 5G. Use o navegador do celular se o leitor abrir uma janela interna que bloqueia o login. O fluxo pede Google e depois a senha do grupo. O QR Code não contém a senha nem o token do player.

A porta TV_PORT opcional é exclusiva do player. Sem endereço HTTPS configurado, o QR Code fica oculto. O modo de demonstração sem credenciais é restrito ao computador local.

## Conectar uma TV pelo controle remoto

Abra **Conectar TV** na página inicial ou acesse `/tv` e salve esse endereço nos favoritos antes de conectar. No celular do anfitrião, abra o grupo e toque em **Telão**. Digite os seis números na TV e escolha **Conectar TV**. O código é privado, funciona uma vez e vale cinco minutos. Gerar um novo código invalida o anterior. A senha do grupo continua separada.

Em **Usar o link direto**, o anfitrião também pode abrir o player no computador ou copiar o endereço privado. Gerar um novo código não desconecta uma TV já vinculada. Ao encerrar o grupo, todos os links e códigos dele deixam de funcionar.

## Escolher música

- **Buscar** compartilha os resultados por 24 horas entre todos os grupos no mesmo banco. Maiúsculas, espaços repetidos e o sufixo karaoke são normalizados. Buscas simultâneas iguais compartilham a consulta ao YouTube. Erros não entram no cache.
- **Colar link** aceita vídeos individuais do YouTube, inclusive links encurtados youtu.be e Shorts. Confira a prévia e toque em +. O servidor extrai o identificador e consulta apenas a API do YouTube. O campo de busca também reconhece URLs.
- **Histórico** reúne os últimos 50 vídeos distintos que cada conta pediu e que o telão terminou de reproduzir, mesmo após o encerramento do grupo. O histórico começa com esta atualização. Músicas puladas ou ainda na fila ficam de fora. O banco registra a conta, o ID do vídeo e o horário. Os convidados continuam limitados a duas músicas na fila.

Links e histórico reutilizam os dados em cache ou consultam videos.list, sem consumir chamadas de search.list. Essas consultas dependem da cota geral da API. A disponibilidade do vídeo pode mudar entre a consulta e a reprodução.
