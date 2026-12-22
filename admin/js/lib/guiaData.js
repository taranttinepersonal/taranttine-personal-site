// Conteúdo do Guia do painel. Mudou uma tela, ajuste aqui.
// Passo: [quem, título, detalhe, rota]. quem: 'voce' | 'aluno' | 'auto'

export const CAMINHOS = [
  {
    id: 'consulta', titulo: 'Consulta de nutrição', resumo: 'Da anamnese em casa ao documento na mão do paciente',
    passos: [
      ['voce', 'Liberar a consultoria', 'Clientes → Consulta → Preparo. Envie o convite pelo WhatsApp.', '#/clientes'],
      ['aluno', 'Responde a anamnese e envia exames', 'No app, antes de chegar.'],
      ['voce', 'Anamnese no consultório', 'Motivo, objetivo e segunda etapa. Salva sozinho.'],
      ['voce', 'Exames e avaliação', 'O leitor lê o arquivo; você anota peso, gordura e medidas.'],
      ['voce', 'Cardápio', 'Já vem montado na meta. Troque o que quiser.'],
      ['voce', 'Entrega', 'Combinados, retorno, "Gerar documento" e "Entregar no app".'],
      ['aluno', 'Baixa o documento', 'Na aba da dieta, "Meu documento da consulta".'],
    ],
  },
  {
    id: 'presencial', titulo: 'Aluno presencial', resumo: 'Do cadastro ao reajuste da ficha',
    passos: [
      ['voce', 'Cadastrar', 'Clientes → + Novo Cliente.', '#/cliente/novo'],
      ['voce', 'Horário fixo', 'Agenda → Fixos → + Horário fixo.', '#/agenda'],
      ['voce', 'Avaliar', 'Clientes → Avaliação.', '#/clientes'],
      ['voce', 'Montar e acompanhar o treino', 'Presenciais: ficha, cargas e semana do ciclo.', '#/presenciais'],
      ['voce', 'Cobrar', 'Pacotes (aulas) ou Financeiro (mensalidade).', '#/pacotes'],
      ['auto', 'Avisa a hora de reajustar', 'Depois de 4 semanas, o nome aparece no topo de Clientes.', '#/clientes'],
    ],
  },
  {
    id: 'online', titulo: 'Aluno online', resumo: 'O que volta para você sem perguntar',
    passos: [
      ['voce', 'Cadastrar e enviar o acesso', 'Clientes → + Novo Cliente.', '#/cliente/novo'],
      ['aluno', 'Anamnese e treino no app', 'O aluno registra cargas e conclui os treinos.'],
      ['voce', 'Montar a ficha', 'Clientes → Treino.', '#/clientes'],
      ['aluno', 'Check-in semanal', 'Para quem tem consultoria liberada.'],
      ['voce', 'Ler e ajustar', 'Check-ins e Evolução.', '#/checkins'],
      ['voce', 'Mostrar o resultado', 'Clientes → Treinos e cargas (cargas mês a mês) e Relatório (avaliações).', '#/clientes'],
    ],
  },
  {
    id: 'conteudo', titulo: 'Conteúdo', resumo: 'Do estudo ao post',
    passos: [
      ['voce', 'Achar e guardar o estudo', 'Radar: Novidades → Virar fonte.', '#/radar'],
      ['voce', 'Escrever o roteiro', '150 palavras para 1 minuto.'],
      ['voce', 'Revisar', 'Texto: cara de IA, frase longa e tempo.', '#/texto'],
      ['voce', 'Gravar e analisar o movimento', 'Vídeo gera o Stories com a análise.', '#/video'],
    ],
  },
  {
    id: 'dinheiro', titulo: 'Dinheiro do mês', resumo: 'Entrou, saiu, sobrou',
    passos: [
      ['voce', 'Planos, pacotes e cobranças', 'Financeiro e Pacotes. Cadastre a chave Pix.', '#/financeiro'],
      ['auto', 'Lembretes no seu celular', 'Ligue o sino no topo do painel.'],
      ['voce', 'Contas fixas e avulsas', 'Despesas → + Conta fixa / + Despesa.', '#/despesas'],
      ['voce', 'Ver a sobra', 'Despesas mostra entrou menos todas as despesas.', '#/despesas'],
    ],
  },
];

export const AULAS = [
  { grupo: 'Seu dia', itens: [
    { id: 'clientes', titulo: 'Clientes', rota: '#/clientes', para: 'A porta de entrada de tudo que é de uma pessoa só.',
      passos: ['Os botões de cada nome abrem as ferramentas daquele cliente.', 'No topo aparecem os aniversários e quem está há 4 semanas sem reajuste.', '"Desativar" tira a pessoa das listas sem apagar o histórico.'],
      caso: ['Um aluno parou de treinar. Apago?', 'Não. Toque em "Desativar": o histórico fica e dá para ativar de novo.'] },
    { id: 'agenda', titulo: 'Agenda', rota: '#/agenda', para: 'Horários fixos, faltas, reposições e trocas do dia.',
      passos: ['Toque num nome para marcar que veio, faltou ou mudar de horário.', 'Na visão Semana, arraste um nome para outro horário (no celular, segure um instante antes).', 'Toda mudança vale só naquele dia. Para virar fixa, toque em "Tornar definitivo".', 'Verde é horário vago.'],
      caso: ['A aluna das 9h está viajando e outra quer o horário hoje. Como faço?', 'Toque no nome das 9h e use "Colocar outro aluno neste horário". Deixe "Só neste dia": semana que vem volta ao normal.'] },
    { id: 'presenciais', titulo: 'Presenciais', rota: '#/presenciais', para: 'A ficha e a progressão de quem treina com você.',
      passos: ['Marque quem é presencial.', 'Dois cliques no cartão: o menu do aluno e a prévia de celular do treino. A prévia também aparece em "Abrir painel".', 'Defina a semana do ciclo para aparecerem as metas de carga e repetições.', '"Trocar aparelho" pode valer só hoje ou ficar na ficha.'],
      caso: ['O aparelho está ocupado. Troco sem mexer na ficha?', 'Sim: "Trocar aparelho" com "Só hoje".'] },
    { id: 'cargas', titulo: 'Treinos e cargas', rota: '#/clientes', para: 'O relatório de cargas de qualquer aluno, a qualquer momento.',
      passos: ['Clientes → dois cliques no nome → "Treinos e cargas" (também há um botão em Evolução e em Relatório).', 'Ele soma todas as fichas, atual e antigas: um valor por exercício, por treino e por mês (a maior carga do mês).', 'Escolha o período e toque em "Gerar PDF". O histórico completo continua guardado.'],
      caso: ['Troquei a ficha do aluno. Perdi as cargas antigas?', 'Não. O relatório busca também as fichas anteriores.'] },
    { id: 'recuperacao', titulo: 'Recuperação', rota: '#/clientes', para: 'Sono, VFC, FC de repouso e esforço que o aluno manda do relógio.',
      passos: ['O aluno abre "⌚ Recuperação" no app e autoriza uma vez. Depois do treino ele copia o link no app Garmin Connect do celular, toca em "Colar o link do treino" e marca o esforço; de manhã digita o sono.', 'Você vê em Clientes → dois cliques → "Recuperação": "Abrir treino" mostra o relatório do relógio. "Completar números" guarda duração e batimentos no banco.', 'Quando sono, VFC ou FC de repouso saem do normal, o nome aparece no topo de Clientes e no Painel presencial.', 'As médias de cada mês entram no relatório "Treinos e cargas".'],
      caso: ['Apareceu o aviso de um aluno. O que faço?', 'Pergunte como ele está antes do treino. Se o cansaço se confirmar, alivie o dia ou aplique o deload da semana.'] },
  ] },
  { grupo: 'Consultoria e nutrição', itens: [
    { id: 'consulta', titulo: 'Consulta', rota: '#/clientes', para: 'A consulta inteira em 6 etapas, com um documento no fim.',
      passos: ['Preparo: liberar a consultoria e conferir o termo de dados.', 'Anamnese, Exames e Avaliação alimentam o cardápio sozinhos.', 'Entrega: a lista de conferência mostra o que falta antes de gerar o documento.'],
      caso: ['O paciente não respondeu a anamnese em casa. E agora?', 'Preencha na etapa Anamnese durante a consulta. Confira no Preparo se a consultoria está liberada.'] },
    { id: 'prescricao', titulo: 'Prescrição e Dieta', rota: '#/clientes', para: 'Cardápio calculado (Prescrição) ou plano simples em texto e arquivo (Dieta).',
      passos: ['Prescrição usa o peso e a gordura mais recentes.', 'Alergias e alimentos recusados ficam de fora.', 'Os modelos de refeição vêm da Biblioteca.'],
      caso: ['O cardápio saiu fora da meta. O que faço?', 'Troque o modelo da refeição que destoa, ou toque em "Remontar automaticamente".'] },
    { id: 'mapa', titulo: 'Mapa, Carnívora e Vias', rota: '#/vias', para: 'Entender o que os números do paciente querem dizer.',
      passos: ['Mapa (no cliente): 7 eixos e as ligações entre eles.', 'Carnívora (no cliente): protocolo de 0 a 24 semanas com exames.', 'Vias (no menu): o estudo da bioquímica, com linguagem para explicar ao paciente.'],
      caso: ['Como explico cetose sem complicar?', 'Abra Vias, escolha o estado e use a linguagem de paciente da ficha.'] },
    { id: 'biblioteca', titulo: 'Biblioteca', rota: '#/biblioteca', para: 'As refeições-modelo e os seus alimentos.',
      passos: ['"+ Novo modelo" cria uma refeição que o cardápio automático pode usar.', 'Cadastre em "Alimentos próprios" o que não está na tabela.'],
      caso: ['Todo paciente recebe o mesmo café da manhã. Por quê?', 'Há poucos modelos de café. Quanto mais modelos, mais variação.'] },
  ] },
  { grupo: 'Dinheiro', itens: [
    { id: 'pacotes', titulo: 'Pacotes', rota: '#/pacotes', para: 'Aulas vendidas por pacote adiantado (começa em janeiro de 2027).',
      passos: ['"Apresentar o modelo" monta a mensagem para o aluno.', '"+ Pacote" cria o pacote.', '"✓ Recebi" registra o pagamento.', 'A semana extra só existe se houver falta avisada.'],
      caso: ['O aluno avisou a falta com 24h. Ele perde a aula?', 'Não: repõe no horário dele, na semana extra do pacote.'] },
    { id: 'financeiro', titulo: 'Financeiro e Despesas', rota: '#/financeiro', para: 'O que entra e o que sai.',
      passos: ['Financeiro: "+ Plano", "+ Cobrança" e a chave Pix.', 'Despesas: contas fixas entram todo mês sozinhas.', 'Separe pessoal de negócio para ler a sobra certa.'],
      caso: ['Como sei se o mês fechou no positivo?', 'Em Despesas, a sobra do mês: o que entrou menos todas as despesas.'] },
  ] },
  { grupo: 'Conteúdo e divulgação', itens: [
    { id: 'radar', titulo: 'Radar', rota: '#/radar', para: 'Sua biblioteca de estudos e as novidades do PubMed.',
      passos: ['Evidências: buscar e copiar a frase ou a citação.', 'Novidades: guardar, descartar ou "Virar fonte".', 'Número só entra depois que você ler o estudo.'],
      caso: ['Quero citar um estudo num Reel.', 'Radar → Evidências → "Copiar citação".'] },
    { id: 'texto', titulo: 'Texto', rota: '#/texto', para: 'Revisar antes de gravar ou postar.',
      passos: ['Escolha Roteiro, Legenda ou WhatsApp.', 'Cole o texto: os trechos marcados aparecem embaixo.', 'No roteiro, fique em até 150 palavras.'],
      caso: ['O roteiro deu 1:40. O que corto?', 'Leve o segundo estudo e os limites para a legenda.'] },
    { id: 'video', titulo: 'Vídeo', rota: '#/video', para: 'Análise do movimento em vídeo para Stories.',
      passos: ['Escolha o vídeo e toque em "Analisar movimento".', '"Gerar vídeo do Stories" e depois "Compartilhar".', 'O vídeo é processado no próprio aparelho.'],
      caso: ['O vídeo do aluno vai para algum servidor?', 'Não. A análise roda no seu aparelho.'] },
    { id: 'relacionamento', titulo: 'Avisos, Indicações e Lista de espera', rota: '#/avisos', para: 'Falar com todos e não perder interessado.',
      passos: ['Avisos: "Enviar aviso" aparece no app dos alunos.', 'Lista de espera: "+ Adicionar" ou "Copiar link".', 'Indicações: registre quem trouxe quem.'],
      caso: ['Abriu um horário. Quem eu chamo?', 'A Lista de espera: o botão do WhatsApp já leva a mensagem pronta.'] },
  ] },
];
