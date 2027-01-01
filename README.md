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

Pedidos da aba **Karaokê** têm prioridade. Nas demais abas, a prioridade se aplica quando o título do vídeo indica karaokê. O selo **Karaokê** identifica esses pedidos. Dentro de cada categoria, vale a ordem de chegada. Assim que o telão recebe o pedido para iniciar a contagem, ele permanece no palco até terminar ou ser pulado pelo anfitrião.

O ícone de lixeira ao lado de cada pedido em espera permite removê-lo após confirmação. O anfitrião pode remover qualquer pedido em espera. Convidados podem remover apenas os próprios. A remoção libera a vaga e não registra uma apresentação. Para avançar a música no topo, apenas o anfitrião pode usar **Pular**.

- **Karaokê** consulta primeiro o catálogo compartilhado pelos grupos. Aceita partes do título ou do nome do canal, em qualquer ordem, sem distinguir acentos ou maiúsculas. O Sing King tem prioridade. Uma busca já feita nas últimas 24 horas ou com pelo menos três correspondências locais dispensa a consulta ao YouTube. Se houver poucos resultados, o app tenta completar a lista no YouTube e mantém as opções locais em caso de falha.
- **Qualquer vídeo** pesquisa o texto digitado no YouTube sem acrescentar “karaoke”. A busca usa a mesma cota de pesquisa, preserva a ordem do YouTube e mantém resultados em cache separado por 24 horas. Os vídeos precisam permitir incorporação.
- **Mostrar mais resultados** exibe mais dez itens já carregados. **Buscar mais no YouTube** faz uma nova consulta para a mesma pesquisa, avançando para a página seguinte quando houver. Cada página pode trazer até 50 vídeos. Os vídeos são identificados pelo ID do YouTube, sem duplicação.
- O anfitrião vê, junto aos resultados, o total de vídeos no catálogo e o número acumulado de buscas atendidas localmente em todos os grupos. O contador não mede a cota restante no Google Cloud.
- **Colar link** aceita vídeos individuais do YouTube, inclusive links encurtados youtu.be e Shorts. Confira a prévia e toque em +. O servidor extrai o identificador e consulta apenas a API do YouTube. As duas abas de pesquisa também reconhecem URLs. O campo e a prévia são limpos quando o pedido por link entra na fila.
- **Histórico** reúne os últimos 50 vídeos distintos que cada conta pediu e que o telão terminou de reproduzir, mesmo após o encerramento do grupo. O histórico começa com esta atualização. Músicas puladas ou ainda na fila ficam de fora. O banco registra a conta, o ID do vídeo e o horário. Os convidados continuam limitados a duas músicas na fila.

Links e histórico reutilizam os dados em cache ou consultam videos.list, sem consumir chamadas de search.list. Essas consultas dependem da cota geral da API. A disponibilidade do vídeo pode mudar entre a consulta e a reprodução.

O catálogo no SQLite recebe apenas resultados públicos de pesquisa. Links colados e históricos pessoais não alimentam a busca compartilhada. Na primeira inicialização, o servidor importa as buscas ainda válidas do cache antigo. A partir de sete dias, verifica os metadados pelo método videos.list em lotes de até 50 a cada cinco minutos e remove vídeos indisponíveis, não públicos ou com incorporação bloqueada. Entradas sem uso ou sem atualização por 28 dias expiram. Consulte as [políticas de armazenamento do YouTube](https://developers.google.com/youtube/terms/developer-policies).

## Resumo da festa por e-mail

Abra `/resumo-exemplo` para ver o modelo com dados fictícios. Em produção, configure o [Brevo](https://www.brevo.com/) para envios transacionais, valide um remetente e crie uma chave de API. No Railway, adicione `BREVO_API_KEY` e `EMAIL_FROM` (somente o endereço verificado, sem nome ou sinais de menor e maior). Aplique as mudanças. Nunca envie as chaves ao GitHub. O envio fica desativado em demonstração ou sem ambas as variáveis.

A partir do próximo login, o servidor registra o e-mail verificado do Google em uma tabela privada. Quem já estava conectado deve sair e entrar novamente. Ao escolher **Encerrar grupo**, o anfitrião vê uma prévia personalizada, a cobertura de endereços e as opções de encerrar com ou sem envio. Cada participante com e-mail verificado recebe uma mensagem separada, inclusive o anfitrião e quem ficou na plateia. O Brevo recebe o endereço individual e o conteúdo do resumo (nomes e pedidos). O app não divulga os endereços ao grupo.

O ranking usa os pedidos concluídos pelo telão após esta atualização, com repetições e empates. Músicas puladas ou pendentes não contam. A data exibida é a do encerramento no horário de Brasília. O fechamento e o registro de envios acontecem na mesma transação. A fila SQLite permanece após reinícios. Falhas transitórias têm até três novas tentativas com a mesma chave de idempotência. O painel do anfitrião mostra o aceite pelo Brevo, não a chegada à caixa de entrada. Confira falhas e entregas nos registros transacionais do Brevo. As cópias de endereços e do repertório na fila são removidas ao concluir o processamento, e o status expira em 24 horas. O cadastro e o histórico pessoal permanecem.

## Sincronização de canais

Com a chave do YouTube já configurada, o servidor sincroniza o @singkingkaraoke em segundo plano. Em **Como funciona → Canais do catálogo**, consulte o andamento e a data da última atualização. Reabra a janela para atualizar os números. A contagem é da última leitura completa ou da leitura em andamento. Ela não inclui buscas comuns.

- A primeira execução percorre a playlist de uploads em páginas de até 50 vídeos. A cada 24 horas o servidor verifica a página mais recente e a cada sete dias percorre o canal inteiro. O SQLite guarda o progresso junto com os vídeos. Em caso de falha, há novas tentativas com espera crescente de um minuto a seis horas.
- O app usa channels.list, playlistItems.list e videos.list, sem gastar buscas de search.list. Uma leitura completa de 7.067 uploads custa cerca de 285 unidades gerais, sem contar novas tentativas. O servidor armazena somente metadados.
- A seleção considera vídeos públicos com “karaoke” ou “karaokê” no título, disponíveis para incorporação e sem restrição regional declarada para o Brasil. Ignora transmissões ao vivo ou agendadas, “Mini Karaoke” e títulos com #Shorts. A reprodução final depende das permissões do YouTube.
- Para acrescentar outro canal, inclua o identificador permanente e o nome de usuário na lista de channels.js. O servidor verifica se ambos correspondem antes de ler a playlist.
