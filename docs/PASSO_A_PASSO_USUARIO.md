# Passo a Passo de Uso do SICAM - Manual do Usuário

Bem-vindo ao **SICAM** (*Sistema de Carta-Imagem e Análise Multitemporal*).  
Este guia explica, em linguagem simples e passo a passo, como a plataforma funciona na prática e como realizar cada tarefa do início ao fim.

---

## 1. O que é o SICAM e como ele funciona?

O SICAM ajuda equipes técnicas a **comparar imagens de satélite de duas datas diferentes** ("Antes" e "Depois") sobre uma área delimitada no mapa, identificar automaticamente áreas onde houve **desmatamento**, **degradação** ou **regeneração da vegetação**, revisar esses apontamentos visualmente e emitir um documento oficial com validade técnica: a **Carta-Imagem em PDF** acompanhada de um **Pacote Técnico (`.zip`)**.

O ciclo completo segue 5 grandes passos:

1. **Delimitar o Caso:** escolher o nome do trabalho e desenhar no mapa a área que será analisada.
2. **Escolher as Imagens:** pesquisar fotos de satélite de uma data antiga (**T0 - Antes**) e de uma data recente (**T1 - Depois**) com o mínimo possível de nuvens sobre a área.
3. **Analisar e Revisar no Mapa:** deixar o sistema calcular as mudanças automaticamente e depois conferir tudo com uma "cortina" deslizante no mapa (podendo descartar alarmes falsos, como sombra de nuvem).
4. **Emitir e Congelar o Resultado:** gerar a Carta-Imagem oficial (folha A4 ou A3) e os arquivos de mapa (`.geojson`, `.kml`, planilha `.csv`). Depois de emitido, o documento ganha um **Selo FROZEN (Congelado)** e não pode mais ser modificado.
5. **Conferir Autenticidade:** qualquer pessoa autorizada pode enviar um PDF ou `.zip` recebido na tela de verificação para ter certeza absoluta de que o arquivo é original e não foi alterado.

---

## 2. Quem faz o quê dentro do sistema?

Cada pessoa entra no sistema com um perfil definido pelo Administrador:

- **Analista**: Criar novos Casos, desenhar áreas no mapa, buscar imagens de satélite, iniciar análises, descartar falsos positivos, emitir Cartas-Imagem oficiais, criar novas versões e verificar autenticidade de arquivos.
- **Auditor**: Visualizar todos os Casos, análises, cortinas comparativas e mapas (somente leitura), baixar documentos emitidos, verificar autenticidade de arquivos e consultar a **Trilha de Auditoria**.
- **Administrador**: Cadastrar novos usuários, mudar perfis, desativar acessos imediatamente, além de consultar Casos, verificar autenticidade e acompanhar a **Trilha de Auditoria**.

---

## 3. Passo 1 - Entrar no sistema

1. Abra o endereço do SICAM no seu navegador.
2. Na tela inicial de acesso, informe seu **E-mail** institucional e sua **Senha**.
3. Clique no botão de entrar.
4. Após o login, você verá no menu lateral seu nome, seu perfil e as opções liberadas para a sua conta.

> **Dica de segurança:** ao terminar seu trabalho em computador compartilhado, clique sempre no botão de sair, ao lado do seu nome, no pé do menu lateral.

---

## 4. Passo 2 (Administrador) - Cadastrar e gerenciar operadores

Se você entrou com o perfil **Administrador**:

1. No menu lateral, clique em **Usuários**.
2. Para adicionar uma nova pessoa à equipe:
   - Preencha **Nome completo**, **Matrícula** (código funcional), **E-mail**, escolha o **Perfil** (*Analista*, *Auditor* ou *Administrador*) e defina uma **Senha** com pelo menos **12 caracteres**.
   - Salve o cadastro. A pessoa já poderá acessar o sistema imediatamente.
3. Para alterar o perfil de alguém ou bloquear o acesso:
   - Localize o operador na lista e abra a edição do cadastro.
   - Se marcar o usuário como **Inativo**, a sessão dele é encerrada e novos acessos são bloqueados imediatamente.

---

## Como as telas funcionam

- O **menu fica na lateral** (no celular, abre pelo botão de três linhas no topo). Cada tela cabe na janela: **a página não rola**. Quando há muito conteúdo, ele fica em **abas** no alto da tela (por exemplo, no caso: *Resumo*, *Dano e referência*, *Séries*, *Execuções*) e só a lista ou a tabela da aba aberta rola.
- O título da tela mostra o caminho (por exemplo, *Casos > Nome do caso*). Clique no nome da página anterior para voltar.

---

## 5. Passo 3 (Analista) - Criar um novo Caso e desenhar a Área de Interesse

1. No menu lateral, clique em **Casos** e depois em **Novo caso**.
2. A tela tem o **mapa ocupando quase tudo** e um **painel à direita** (embaixo, no celular) com três etapas em abas:
   - **Local:** escolha o **Estado** e digite o **Município** para centralizar o mapa.
   - **Área:** acompanhe a área desenhada (hectares, vértices e projeção) e o que falta para ela ser aceita.
   - **Caso:** preencha o **Título** e, se quiser, a **Referência externa**, as **Observações** e o **Responsável**.
3. **Desenhe a área no mapa**, pelos botões sobre o mapa: **Navegar**, **Quadrante** (dois cliques), **Polígono** (clique nos vértices e feche no primeiro ponto) ou **Importar** um arquivo pronto (`.geojson`, KML, KMZ ou shapefile zipado). Para ir direto a um ponto, digite a coordenada no campo **Ir para coordenada**. Os botões **Satélite**, **Mapa** e **Grade** trocam o fundo.
4. Clique em **Criar caso** (o botão fica sempre visível no rodapé do painel; só liga quando a área é válida). Se faltar o título, o painel abre na aba **Caso** e mostra o aviso.
   - O sistema cria automaticamente o **código de protocolo** e calcula os municípios atravessados.
   - **Atenção:** depois de criado, o **desenho da área e o protocolo nunca mais podem ser alterados**. Título e referência externa podem ser editados na página do caso (botão **Editar**).

---

## 6. Passo 4 (Analista) - Buscar imagens de satélite (Antes e Depois)

Na página do caso, clique em **Comparar duas datas** (para a carta com vários anos, use o botão **Nova linha do tempo**). A tela tem quatro etapas, em abas numeradas: **1. Período**, **2. Cenas**, **3. Parâmetros** e **4. Iniciar**. Ao buscar as cenas, a tela já passa para a etapa 2.

1. **Escolha os períodos de pesquisa:**
   - Em **Janela T0 (Antes)**, informe a data inicial e final do período mais antigo que você quer usar como base (limite de até 180 dias por busca).
   - Em **Janela T1 (Depois)**, informe a data inicial e final do período mais recente para comparação.
   - Você também pode ajustar o limite máximo de nuvens da cena e quais catálogos consultar (*AWS Earth Search* / *INPE Brazil Data Cube*).
2. Clique para **Buscar Cenas**:
   - O sistema verifica as imagens disponíveis e mede **quanta nuvem existe exatamente em cima da sua área desenhada**, ordenando primeiro as opções mais limpas.
   - **Cobertura e multi-tile:** quando a sua área pega mais de um quadrado do satélite na mesma data, a lista já junta as imagens automaticamente com uma etiqueta indicando que é um mosaico.
   - Clique para visualizar a **miniatura** de cada candidata antes de escolher e veja o percentual de nuvem real na AOI.
3. Selecione **uma cena para T0 (Antes)** e **uma cena para T1 (Depois)**:
   - Se as duas datas escolhidas estiverem em épocas do ano muito diferentes (mais de 60 dias de diferença no calendário anual, como comparar período seco com período chuvoso), aparecerá um **aviso de sazonalidade** lembrando que folhas mais secas ou verdes pela estação podem influenciar o cálculo.
   - **Tamanho da área:** o sistema aceita áreas de até **40.000 ha**. Áreas muito compridas e estreitas também podem ser recusadas no momento do desenho, mesmo abaixo desse valor, porque a imagem de trabalho (10 m por pixel) tem um tamanho máximo; nesse caso, divida a área em mais de um caso.
   - **Aviso de dados incompletos:** se parte da sua área não tiver imagem legível (por exemplo, um quadrado do satélite que não pôde ser lido), a análise é concluída com um aviso amarelo informando o percentual de cobertura. Essa parte **não é contada como nuvem** e não é analisada: revise com cuidado antes de emitir a carta.
   - **Falha na emissão:** se a geração da Carta-Imagem falhar, um aviso vermelho com o motivo permanece na tela (mesmo depois de recarregar) e a análise continua em revisão, para você tentar emitir de novo.
4. **Escolha o modo de cálculo (Preset Espectral):**
   - **Padrão Técnico (`TECHNICAL_STANDARD`):** configuração recomendada para a maioria dos monitoramentos.
   - **Conservador (`CONSERVATIVE`):** exige sinais mais fortes e áreas maiores antes de marcar um alerta, reduzindo falsos positivos.
   - **Personalizado (`CUSTOM`):** libera ajuste fino dos parâmetros dentro de faixas técnicas seguras e registra automaticamente no relatório que foram usados parâmetros customizados.

---

## 7. Passo 5 - Iniciar a análise e acompanhar ao vivo

1. Confira o resumo com a cena T0, a cena T1 e o modo escolhido, e clique para **Disparar Análise**.
2. Você será levado automaticamente para a tela de acompanhamento da execução.
3. A barra de progresso mostra em tempo real em qual etapa o servidor está (sem precisar ficar apertando F5):
   - Na fila de processamento;
   - Lendo as bandas das imagens de satélite;
   - Calculando as diferenças de vegetação ($\Delta\text{NDVI}$) e removendo nuvens;
   - Gerando os polígonos e as imagens finais em alta qualidade;
   - Pronto para revisão técnica!

---

## 8. Passo 6 (Analista) - Revisar o mapa com a Cortina Comparativa e limpar falsos alertas

Quando o status mudar para **Pronto para Revisão**, a tela libera o mapa comparativo e a tabela de resultados:

1. **Explore a Cortina Comparativa ($T_0 \times T_1$):**
   - No centro do mapa existe uma **linha vertical com alça de arraste** (ou você pode usar a barra deslizante abaixo do mapa).
   - Arrastando para a direita você vê mais da imagem antiga (**T0 - Antes**); arrastando para a esquerda você revela a imagem recente (**T1 - Depois**), facilitando comparar exatamente o mesmo pedaço de terra nas duas datas.
2. **Alterne as visualizações acima do mapa:**
   - **Cor Natural (RGB):** mostra a paisagem como os nossos olhos veem (verde da floresta, solo exposto, rios).
   - **Falsa-Cor (NIR):** destaca a vegetação viva em tons fortes, ajudando a enxergar áreas onde a mata perdeu vigor ou foi raleada.
   - **Máscara $\Delta\text{NDVI}$ + SCL:** liga/desliga a camada colorida de áreas alteradas e permite regular a transparência para ver a foto de satélite por baixo.
   - **Polígonos Vetorizados:** exibe os contornos numerados (`P1`, `P2`, `P3`...) em ordem da maior área para a menor.
   - **Mapa de fundo e Enquadrar AOI:** permite alternar entre mapa de ruas, satélite ou fundo escuro técnico, e centralizar o zoom de volta na área do caso com um clique.
3. **Descartar falsos positivos (Curadoria):**
   - Clicando em um polígono no mapa ou na tabela abaixo dele, você confere sua área em hectares, classe (*Desmatamento*, *Degradação* ou *Regeneração*) e coordenadas.
   - Se perceber que um polígono detectado foi causado por sombra de nuvem, névoa ou ruído da imagem, clique para **Descartar como falso positivo**.
   - Digite uma **justificativa técnica clara** (mínimo de 15 caracteres) explicando o motivo e confirme.
   - O sistema recalcula os totais de hectares da análise na hora, desconsiderando o polígono descartado (mas mantendo o registro completo da sua justificativa para auditoria). Caso mude de ideia antes de congelar o documento, é possível restaurar o polígono.
4. **Confirmar o que o sistema marcou:**
   - Tudo que o sistema marca nasce como "detectado automaticamente". Confirme polígono a polígono, ou use o botão **Confirmar todas** na janela de emissão quando concordar com o conjunto.
   - A carta só é emitida com todas as marcações revisadas. Se você escolher **Emitir sem revisar**, a carta sai com o aviso "Detecção automática não revisada" e a sua escolha fica registrada na auditoria.
   - **Nunca troca o ano:** a cortina mostra as datas da comparação que você abriu. Se não existir foto de alta resolução do ano de um dos lados (por exemplo, nenhuma foto de 2021 para a área), o sistema NÃO coloca uma foto de outro ano no lugar: avisa qual ano falta e abre na cena Sentinel-2 da data analisada. Você ainda pode voltar ao modo de alta resolução e escolher uma safra na lista; a data de cada lado sempre aparece no mapa.

---

## 9. Passo 7 (Analista) - Emitir a Carta-Imagem, baixar arquivos e criar novas versões

Quando a revisão estiver concluída:

1. Clique no botão para **Emitir Carta-Imagem & Congelar Versão**.
2. Na janela que abrir:
   - Escolha o tamanho do papel: **A3** (folha grande, ideal para mapas detalhados) ou **A4**.
   - Se desejar, escreva **Observações técnicas** para aparecerem na legenda do documento oficial e no manifesto.
   - Se houver marcações sem revisão, a janela mostra quantas são. Use **Confirmar todas** ou marque **Emitir sem revisar** (o botão de emitir só libera depois de uma das duas).
   - Na tela da série (pacote com todos os anos), quando o sistema avisar que há marcações sem revisão, cada botão já gera o pacote: **Confirmar todas e gerar o pacote** ou **Gerar sem revisão humana**. Não é preciso clicar em Gerar pacote outra vez.
   - Quando o sistema ficar em dúvida se há nuvem sobre o lote, o pacote não sai e aparece o quadro **Há nuvem sobre o lote?** com a miniatura de cada ano em dúvida. Clique em **Aprovar** (o lote aparece bem) ou **Recusar** (o sistema procura outra foto do ano). Respondida a última, o pacote é gerado de novo; a resposta fica na auditoria e não é perguntada outra vez.
   - Ano sem nenhuma foto nítida entra na carta com a imagem de 10 m, marcada como **Baixa resolução**. As imagens Landsat de 1998 e 2008 também aparecem, marcadas com **30 m**.
   - Clique para confirmar a emissão.
3. Acompanhe o progresso na tela enquanto o sistema gera a prancha cartográfica em alta resolução (300 DPI) e empacota todos os arquivos.
4. **O Selo `FROZEN` (Congelado):**
   - Ao finalizar, a versão recebe o selo **`FROZEN`**. A partir desse instante, ninguém mais pode alterar os polígonos ou descartes desta versão, garantindo que o documento impresso e os dados digitais permaneçam idênticos ao que foi aprovado.
5. **Fazer downloads:**
   - Clique em **Baixar Carta-Imagem (.pdf)** para obter o mapa pronto para anexar em processos ou imprimir;
   - Clique em **Baixar Pacote Técnico (.zip)** para obter o kit completo contendo o PDF, planilha `.csv` dos polígonos, arquivos vetoriais `.geojson` e `.kml` (para abrir em Google Earth ou QGIS), as imagens PNG de evidência e o arquivo `05_manifesto_auditoria.json` com todos os códigos de verificação **SHA-256**.
6. **Precisa refazer com outras datas ou ajustes?**
   - Use a barra de versões no topo da análise (`v1`, `v2`...) e clique em **+ Nova Versão**. A versão congelada anterior continua preservada intacta no histórico para comparação, enquanto você cria a `v2`.

---

## 10. Passo 8 (Todos os perfis) - Verificar a autenticidade de um documento recebido

Se alguém encaminhar a você uma **Carta-Imagem em `.pdf`** ou um **Pacote Técnico `.zip`** e você quiser confirmar se ele é verdadeiro e não foi editado por terceiros:

1. No menu superior, clique em **Verificar Integridade**.
2. Escolha uma das duas formas de conferir:
   - **Enviar o arquivo (recomendado):** arraste ou selecione o arquivo `.pdf` ou `.zip` (até 100 MB). O sistema calcula a "impressão digital" matemática (**SHA-256**) do arquivo e compara com o banco oficial.
   - **Colar o código SHA-256:** se você recebeu apenas o código de 64 letras e números que vem impresso na Carta-Imagem ou no manifesto, cole o código no campo indicado.
3. Clique em verificar:
   - **Autêntico / Verificado:** exibe o código do protocolo, título do caso, município, versão, escala cartográfica, áreas medidas, data exata da emissão e nome/matrícula de quem emitiu.
   - **Não encontrado / Divergente:** significa que o arquivo não foi emitido por esta base oficial do SICAM ou teve algum byte modificado após a emissão.

---

## 11. Passo 9 (Auditor e Administrador) - Consultar a Trilha de Auditoria

Para fiscalizar quem fez o quê e quando no sistema:

1. No menu superior, clique em **Trilha de Auditoria**.
2. Use os filtros disponíveis (tipo de ação, entidade, identificador de correlação ou intervalo de datas) para localizar eventos específicos, como logins, criação de casos, descartes de polígonos, emissões congeladas ou downloads de pacotes.
3. Navegue pelos registros em ordem cronológica reversa. Cada linha mostra data/hora, operador responsável, matrícula, endereço IP e os detalhes técnicos da operação - nenhum registro de auditoria pode ser editado ou apagado.
