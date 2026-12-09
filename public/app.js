const $ = (s) => document.querySelector(s);
const state = { page: 'overview', user: null, departments: [], employees: [], schedules: [], holidays: [], templates: [], scheduleView: 'calendar', scheduleDiagnostics: null };
const canManage = () => ['admin','gestor'].includes(state.user?.role);
async function api(url, options={}) {
  const r = await fetch('/api'+url, { credentials:'same-origin', headers:{'Content-Type':'application/json', ...(options.headers||{})}, ...options });
  const data = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(data.error || 'Falha na operação.');
  return data;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.addEventListener('click',async event=>{
  const button=event.target.closest('#fill-from-models');
  if(!button)return;
  event.preventDefault();
  const scheduleId=$('#schedule-select')?.value;
  if(!scheduleId){alert('Selecione uma escala primeiro.');return;}
  const linked=state.employees.filter(e=>e.active&&e.schedule_template_id);
  if(!confirm('REGERAR TODA a escala selecionada usando os modelos vinculados e as regras dos colaboradores?\\n\\nModelos vinculados: '+linked.length+' colaborador(es).\\n\\nATENÇÃO: todas as marcações atuais desta escala serão apagadas e recriadas. Alterações manuais serão perdidas.'))return;
  button.disabled=true;button.textContent='Regerando...';
  try{
    const result=await api('/schedules/'+scheduleId+'/fill-from-models',{method:'POST',body:JSON.stringify({})});
    state.selectedSchedule=String(scheduleId);
    await loadBase();
    await schedules();
    const warnings=result.warnings||[],pending=result.pending||[];
    const details=[
      'Regeração concluída.',
      'Novas marcações: '+result.inserted,
      'Marcações preservadas: '+result.preserved,
      'Colaboradores com modelo: '+result.templates,
      'Pendências: '+pending.length,
      'Alertas: '+warnings.length,
      '',
      'A escala foi reconstruída com base nos modelos e regras atuais.',
      '',
      warnings.length?'ALERTAS:\\n'+warnings.map((w,i)=>(i+1)+'. '+(typeof w==='string'?w:(w.issue||JSON.stringify(w)))).join('\\n'):'Nenhum alerta gerado.',
      pending.length?'\\nPENDÊNCIAS:\\n'+pending.map((p,i)=>(i+1)+'. '+(p.employee?p.employee+': ':'')+(p.reason||p.issue||JSON.stringify(p))).join('\\n'):''
    ];
    alert(details.join('\\n'));
  }catch(err){
    alert('Não foi possível preencher a escala: '+err.message);
    button.disabled=false;button.textContent='Regerar escala com modelos vinculados';
  }
});
async function boot(){
  try { const d=await api('/me'); state.user=d.user; showApp(); }
  catch { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); }
}
function showApp(){ $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#user-email').textContent=state.user.email; navigate(state.page); }
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);try{const d=await api('/login',{method:'POST',body:JSON.stringify({email:f.get('email'),password:f.get('password')})});state.user=d.user;$('#login-error').textContent='';showApp();}catch(err){$('#login-error').textContent=err.message;}});
$('#logout').addEventListener('click',async()=>{await api('/logout',{method:'POST'});state.user=null;boot();});

document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
async function loadBase(){[state.departments,state.employees,state.schedules,state.holidays,state.templates]=await Promise.all([api('/departments'),api('/employees'),api('/schedules'),api('/holidays'),api('/schedule-templates')]);}
async function navigate(page){
  const views=['schedule-weekly','schedule-rules','schedule-conflicts'];
  if(views.includes(page)){state.scheduleView=page;page='schedules';}
  else if(page==='schedules')state.scheduleView='calendar';
  state.page=page;
  document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b.dataset.page===page||b.dataset.page===state.scheduleView));
  const names={overview:'Início',schedules:'Escalas',teams:'Equipes',employees:'Colaboradores',departments:'Setores',timekeeping:'Ponto',administration:'Administração',holidays:'Feriados',backups:'Backup e restauração',help:'Ajuda','schedule-weekly':'Conferência semanal','schedule-rules':'Regras e pendências','schedule-conflicts':'Conflitos de cobertura'};
  $('#page-title').textContent=page==='schedules'&&state.scheduleView!=='calendar'?names[state.scheduleView]:names[page]||'SL Escalas 5x2';
  const root=$('#page');root.innerHTML='<p class="muted">Carregando...</p>';
  try{await loadBase();if(page==='help'){help();return;}await ({overview,employees,departments,schedules,holidays,timekeeping,backups,teams,administration}[page])();}
  catch(e){root.innerHTML='<div class="warning">'+esc(e.message)+'</div>';}
}

function teams(){
 $('#page').innerHTML=`<div class="hub-intro"><h3>Gestão de equipes</h3><p>Cadastre pessoas, organize setores e configure os modelos de jornada em um só lugar.</p></div><div class="hub-grid"><button class="hub-card" data-go="employees"><b>Colaboradores</b><small>Cadastro, jornada, vínculo com setor e modelo 5x2.</small><span>Abrir →</span></button><button class="hub-card" data-go="departments"><b>Setores e equipes</b><small>Organização das equipes e cobertura de fim de semana.</small><span>Configurar →</span></button></div>`;
 $('#page').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
}
function administration(){
 $('#page').innerHTML=`<div class="hub-intro"><h3>Administração</h3><p>Configurações gerais e proteção dos dados do SL Escalas 5x2.</p></div><div class="hub-grid"><button class="hub-card" data-go="holidays"><b>Feriados</b><small>Calendário de feriados nacionais, estaduais e municipais.</small><span>Abrir →</span></button><button class="hub-card" data-go="backups"><b>Backup e restauração</b><small>Criar cópias de segurança e recuperar dados.</small><span>Gerenciar →</span></button><button class="hub-card" data-go="help"><b>Ajuda do sistema</b><small>Orientações de uso e procedimentos.</small><span>Consultar →</span></button></div>`;
 $('#page').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
}

function help(){
 const articles=[
  {id:'inicio',title:'Primeiros passos',group:'Começando',body:`<p>Use esta sequência para configurar o SL Escalas 5x2 pela primeira vez:</p><ol><li>Cadastre os <b>setores e equipes</b>.</li><li>Cadastre os <b>colaboradores</b>, setor e jornada contratual.</li><li>Cadastre os <b>feriados</b> aplicáveis à localidade.</li><li>Em <b>Escalas e Excel</b>, crie um modelo na Biblioteca de modelos 5x2.</li><li>Associe o modelo aos colaboradores que irão utilizá-lo.</li><li>Crie o período da escala e preencha os dias vazios com os modelos.</li><li>Confira a grade, os alertas e a validação; só depois publique.</li></ol><p class="warning">A geração cria marcações em rascunho. Não publique sem revisão do RH/DP.</p>`},
  {id:'setores',title:'Cadastrar setores e equipes',group:'Cadastros',body:`<ol><li>Abra <b>Setores e equipes</b>.</li><li>Informe o nome do setor.</li><li>Escolha o modo de escala oferecido pelo cadastro.</li><li>Clique em <b>Adicionar setor</b>.</li></ol><p>Organize os colaboradores no setor correto antes de montar a escala. A exclusão de setor pode ser bloqueada quando houver colaboradores vinculados.</p>`},
  {id:'colaboradores',title:'Cadastrar colaboradores e jornada',group:'Cadastros',body:`<ol><li>Abra <b>Colaboradores</b>.</li><li>Informe nome, setor e jornada semanal contratual.</li><li>Escolha o ciclo alternado por equipe ou individual por data.</li><li>Se for individual, informe a data real de início do ciclo.</li><li>Clique em <b>Cadastrar</b>.</li></ol><p>Na lista, é possível ajustar o modo do ciclo e sua data inicial. Colaboradores inativos continuam preservados no histórico.</p><p class="warning">A jornada deve refletir o contrato e as regras aplicáveis. O padrão 5x2 não define sozinho a quantidade de horas diárias.</p>`},
  {id:'modelos',title:'Criar e administrar modelos 5x2',group:'Modelos e rodízios',body:`<ol><li>Abra <b>Escalas e Excel</b> e localize a Biblioteca de modelos 5x2.</li><li>Informe um nome para o modelo, horário de entrada e saída e intervalo.</li><li>Defina os dias de trabalho e as duas folgas.</li><li>O modelo fixo exige cinco dias de trabalho e duas folgas consecutivas na semana.</li><li>Clique em <b>Salvar modelo</b>.</li></ol><p>Use <b>Editar</b> para alterar, <b>Duplicar</b> para criar uma cópia e <b>Arquivar</b> para retirar um modelo de uso sem apagar o histórico. Alterar um modelo não deve ser tratado como alteração retroativa de escalas já existentes.</p>`},
  {id:'rodizio',title:'Rodízio técnico — dois técnicos por domingo',group:'Modelos e rodízios',body:`<p>Este modelo distribui a cobertura entre quatro técnicos em duplas: posições 1 e 2 em uma semana, posições 3 e 4 na seguinte. Assim, dois técnicos trabalham em cada domingo.</p><ul><li>Os dois técnicos escalados no domingo descansam terça e quarta daquela semana.</li><li>Os outros dois técnicos descansam sábado e domingo.</li><li>Todos mantêm cinco dias de trabalho e duas folgas consecutivas; no sábado, trabalham os dois técnicos da dupla de domingo.</li><li>A dupla alterna semanalmente para distribuir a cobertura.</li></ul><p><b>Configuração:</b> selecione “Técnica externa — 2 técnicos por domingo (duplas alternadas)”. Vincule os quatro técnicos ativos ao mesmo modelo e atribua posições únicas de 1 a 4. A ordem reinicia a cada mês.</p><p class="warning">O modelo exige exatamente quatro técnicos ativos no mesmo setor/modelo e posições únicas. Confira a prévia e resolva as pendências antes de publicar.</p>`},
  {id:'periodo',title:'Criar período e preencher automaticamente',group:'Gerar e revisar',body:`<ol><li>Na página <b>Escalas e Excel</b>, informe título, data inicial, data final e jornada do período.</li><li>Clique em <b>Criar período</b>.</li><li>Selecione o período criado na lista de escala.</li><li>Se desejar, filtre por setor para facilitar a conferência.</li><li>Clique em <b>Preencher escala com modelos vinculados</b>.</li><li>Confirme a operação. O preenchimento usa os modelos vinculados e preenche apenas células vazias.</li></ol><p><b>Importante:</b> as marcações já existentes são preservadas. Revise o resultado na grade antes de fazer alterações manuais ou publicar.</p>`},
  {id:'validacao',title:'Conferir folgas, pendências e publicar',group:'Gerar e revisar',body:`<ol><li>Confira todas as datas e colaboradores na grade.</li><li>Verifique se cada ciclo 5x2 tem cinco dias de trabalho e duas folgas consecutivas.</li><li>No rodízio técnico, confirme dois técnicos escalados por domingo e a alternância das duplas.</li><li>Confira pelo menos um domingo de descanso por técnico em cada mês.</li><li>Revise horários, intervalos, feriados, extras, plantões e marcações pendentes.</li><li>Resolva todos os alertas e valide a escala com o RH/DP.</li><li>Use <b>Publicar</b> somente após a conferência e confirmação.</li></ol><p>Uma escala publicada pode voltar para rascunho por ação autorizada. Isso não substitui o registro e a comunicação interna de alterações.</p>`},
  {id:'excel',title:'Exportar para Excel',group:'Gerar e revisar',body:`<ol><li>Abra <b>Escalas e Excel</b>.</li><li>Selecione o período desejado.</li><li>Clique em <b>Baixar Excel (.xls)</b> na área de exportação por setor.</li><li>Abra o arquivo e confira as abas e os dados antes de distribuir.</li></ol><p>O arquivo é uma cópia para consulta/compartilhamento. As alterações feitas no Excel não atualizam automaticamente o sistema.</p>`},
  {id:'feriados',title:'Cadastrar feriados',group:'Cadastros',body:`<ol><li>Abra <b>Feriados</b>.</li><li>Informe a data e a descrição do feriado.</li><li>Clique em <b>Salvar feriado</b>.</li></ol><p>Cadastre feriados nacionais, estaduais e municipais que se aplicam à unidade e confirme com o RH/DP o tratamento correto para cada equipe.</p>`},
  {id:'seguranca',title:'Boas práticas e histórico',group:'Administração',body:`<ul><li>Não compartilhe usuários e senhas.</li><li>Use permissões administrativas apenas para quem precisa gerenciar cadastros e publicar escalas.</li><li>Não apague períodos ou colaboradores para corrigir uma marcação sem avaliar o impacto histórico.</li><li>Faça as correções na escala em rascunho e mantenha o DP informado.</li><li>Guarde os arquivos exportados de acordo com a política interna da empresa.</li></ul><p>Este guia descreve as funções disponíveis na aplicação. Não substitui convenção coletiva, orientação jurídica ou validação do Departamento Pessoal.</p>`}
 ];
 const root=$('#page');
 root.innerHTML=`<div class="help-intro"><div><h3>Como podemos ajudar?</h3><p class="muted">Manual de uso do SL Escalas 5x2 — Sem Limite Telecom</p></div><input id="help-search" type="search" placeholder="Pesquisar no manual: modelos, folgas, Excel..."></div><div class="help-layout"><aside class="help-index"><b>Índice do manual</b><div id="help-links">${articles.map(a=>`<button type="button" data-help-id="${a.id}">${a.title}</button>`).join('')}</div></aside><section id="help-article" class="panel help-article"><span class="pill">Começando</span><h3>Primeiros passos</h3>${articles[0].body}</section></div><div class="panel"><h3>Precisa de ajuda?</h3><p class="muted">Se encontrar uma tela diferente deste manual, anote o nome da página e a mensagem apresentada para facilitar o suporte.</p></div>`;
 const show=a=>{root.querySelectorAll('[data-help-id]').forEach(b=>b.classList.toggle('active',b.dataset.helpId===a.id));$('#help-article').innerHTML=`<span class="pill">${a.group}</span><h3>${a.title}</h3>${a.body}`;};
 root.querySelectorAll('[data-help-id]').forEach(b=>b.onclick=()=>show(articles.find(a=>a.id===b.dataset.helpId)));
 $('#help-search').oninput=()=>{const q=$('#help-search').value.toLocaleLowerCase('pt-BR');const matches=articles.filter(a=>(a.title+' '+a.group+' '+a.body.replace(/<[^>]*>/g,' ')).toLocaleLowerCase('pt-BR').includes(q));$('#help-links').innerHTML=matches.map(a=>`<button type="button" data-help-id="${a.id}">${a.title}</button>`).join('')||'<p class="muted">Nenhum tópico encontrado.</p>';root.querySelectorAll('[data-help-id]').forEach(b=>b.onclick=()=>show(articles.find(a=>a.id===b.dataset.helpId)));if(q&&matches.length===1)show(matches[0]);};
}

async function backups(){
 const root=$('#page');
 root.innerHTML='<div class="panel"><h3>Backup e restauração</h3><p class="muted">Proteja os cadastros, escalas, marcações, modelos, feriados e dados do ponto.</p><div class="actions"><button id="create-backup" class="primary">Fazer backup agora</button><button id="refresh-backups" class="secondary">Atualizar histórico</button></div><p id="backup-status" class="muted">Carregando histórico...</p></div><section class="panel"><h3>Histórico de backups</h3><div id="backup-list">Carregando...</div></section><div class="warning">A restauração substitui os dados atuais do sistema pelos dados da cópia escolhida. Faça um backup atual antes de restaurar.</div>';
 const load=async()=>{
  const list=$('#backup-list');list.innerHTML='<p class="muted">Carregando...</p>';
  try{const rows=await api('/backups');$('#backup-status').textContent=rows.length+' backup(s) armazenado(s) no banco de dados.';list.innerHTML=rows.length?'<div class="table-wrap"><table><thead><tr><th>Backup</th><th>Data e hora</th><th>Registros</th><th>Ações</th></tr></thead><tbody>'+rows.map(b=>'<tr><td><b>'+esc(b.label)+'</b><small>#'+b.id+'</small></td><td>'+new Date(b.created_at).toLocaleString('pt-BR')+'</td><td>'+Object.values(b.record_counts||{}).reduce((a,n)=>a+Number(n||0),0)+'</td><td><button class="secondary" data-download="'+b.id+'">Baixar JSON</button> <button class="danger" data-restore="'+b.id+'">Restaurar</button> <button class="danger" data-delete-backup="'+b.id+'">Excluir</button></td></tr>').join('')+'</tbody></table></div>':'<p class="muted">Nenhum backup criado ainda.</p>';}
  catch(e){list.innerHTML='<p class="error">'+esc(e.message)+'</p>';}
 };
 await load();
 $('#create-backup').onclick=async()=>{const btn=$('#create-backup');btn.disabled=true;btn.textContent='Salvando backup...';try{const b=await api('/backups',{method:'POST',body:JSON.stringify({label:'Backup manual'})});$('#backup-status').textContent='Backup #'+b.id+' criado com sucesso.';await load();}catch(e){$('#backup-status').textContent='Falha: '+e.message;}finally{btn.disabled=false;btn.textContent='Fazer backup agora';}};
 $('#refresh-backups').onclick=load;
 $('#backup-list').onclick=async e=>{const d=e.target.closest('[data-download]'),r=e.target.closest('[data-restore]'),x=e.target.closest('[data-delete-backup]');if(d){window.location.href='/api/backups/'+d.dataset.download+'/download';return;}if(x){const id=x.dataset.deleteBackup;if(!confirm('Excluir permanentemente o backup #'+id+'? Esta ação não pode ser desfeita.'))return;x.disabled=true;try{const out=await api('/backups/'+id,{method:'DELETE'});$('#backup-status').textContent=out.message;await load();}catch(err){alert('Não foi possível excluir o backup: '+err.message);x.disabled=false;}return;}if(r){const id=r.dataset.restore;if(!confirm('ATENÇÃO: restaurar o backup #'+id+' substituirá os dados atuais de colaboradores, setores, escalas, marcações, modelos, feriados e ponto. Deseja continuar?'))return;if(!confirm('Confirma definitivamente? Recomendamos criar um backup do estado atual antes de prosseguir.'))return;r.disabled=true;try{const out=await api('/backups/'+id+'/restore',{method:'POST',body:JSON.stringify({confirm:true})});alert(out.message);await loadBase();await load();}catch(err){alert(err.message);r.disabled=false;}}};
}

function overview(){
 const active=state.employees.filter(x=>x.active).length;
 const draft=state.schedules.filter(x=>String(x.status||'').toLowerCase()==='rascunho').length;
 const published=state.schedules.filter(x=>String(x.status||'').toLowerCase()==='publicada').length;
 const next=state.schedules[0];
 $('#page').innerHTML=`<section class="welcome-panel"><div class="welcome-copy"><span class="welcome-kicker">GESTÃO DE ESCALAS • SEM LIMITE</span><h3>Organize sua equipe.<br><em>Tenha tudo sob controle.</em></h3><p>Gerencie jornadas, folgas e equipes em um só lugar, com clareza do planejamento à publicação.</p><div class="welcome-actions"><button type="button" data-go="schedules" class="welcome-primary">Montar uma escala <span>→</span></button><button type="button" data-go="employees" class="welcome-secondary">Gerenciar equipe</button></div></div><div class="welcome-art" aria-hidden="true"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-calendar"><div class="art-calendar-top"><span>SEMANA</span><b>5 × 2</b></div><div class="art-days"><i>SEG</i><i>TER</i><i>QUA</i><i>QUI</i><i>SEX</i><i>SÁB</i><i>DOM</i><b>✓</b><b>✓</b><b>✓</b><b>✓</b><b>✓</b><small>F</small><small>F</small></div><span class="art-calendar-foot">JORNADA ORGANIZADA</span></div><span class="art-orb">SL</span></div></section>
 <div class="dashboard-section-heading"><div><span class="section-eyebrow">RESUMO DA OPERAÇÃO</span><h3>Visão rápida</h3></div><span class="updated-label">Dados do sistema</span></div>
 <div class="dashboard-metrics">
  <article class="dashboard-metric"><span class="metric-icon blue">♙</span><div><small>Colaboradores ativos</small><strong>${active}</strong><span class="metric-foot">Pessoas na operação</span></div></article>
  <article class="dashboard-metric"><span class="metric-icon orange">▤</span><div><small>Setores e equipes</small><strong>${state.departments.length}</strong><span class="metric-foot">Estrutura cadastrada</span></div></article>
  <article class="dashboard-metric"><span class="metric-icon violet">▦</span><div><small>Escalas cadastradas</small><strong>${state.schedules.length}</strong><span class="metric-foot">${published} publicadas · ${draft} em rascunho</span></div></article>
  <article class="dashboard-metric"><span class="metric-icon green">▣</span><div><small>Feriados cadastrados</small><strong>${state.holidays.length}</strong><span class="metric-foot">Datas especiais registradas</span></div></article>
 </div>
 <div class="dashboard-columns"><section class="dashboard-main"><div class="dashboard-section-heading"><div><span class="section-eyebrow">ATALHOS</span><h3>O que você precisa fazer?</h3></div></div><div class="action-grid">
  <button type="button" class="action-card" data-go="schedules"><span class="action-icon blue">▦</span><b>Montar escala</b><small>Crie o período, gere os turnos e revise as folgas.</small><span class="action-arrow">→</span></button>
  <button type="button" class="action-card" data-go="employees"><span class="action-icon orange">♙</span><b>Cadastrar pessoas</b><small>Adicione colaboradores e configure suas jornadas.</small><span class="action-arrow">→</span></button>
  <button type="button" class="action-card" data-go="departments"><span class="action-icon violet">▤</span><b>Organizar setores</b><small>Estruture as equipes e seus modelos de escala.</small><span class="action-arrow">→</span></button>
  <button type="button" class="action-card" data-go="holidays"><span class="action-icon green">▣</span><b>Configurar feriados</b><small>Cadastre datas nacionais, estaduais e municipais.</small><span class="action-arrow">→</span></button>
 </div><div class="workflow-panel"><div><span class="section-eyebrow">FLUXO RECOMENDADO</span><h3>Da configuração à publicação</h3><p>Use esta sequência para montar uma escala com mais segurança.</p></div><div class="workflow-steps"><div><i>01</i><span><b>Cadastre a equipe</b><small>Setores, pessoas e jornadas</small></span></div><div><i>02</i><span><b>Configure os modelos</b><small>Folgas, horários e rodízios</small></span></div><div><i>03</i><span><b>Gere e revise</b><small>Confira alertas e cobertura</small></span></div><div><i>04</i><span><b>Publique e exporte</b><small>Compartilhe a escala final</small></span></div></div></div></section>
 <aside class="dashboard-side"><div class="side-info-card"><span class="section-eyebrow">ACOMPANHAMENTO</span><h3>Seu painel de controle</h3><p>Antes de publicar uma escala, confira os pontos essenciais:</p><ul><li><span class="check-mark">✓</span> Equipes e responsáveis cadastrados</li><li><span class="check-mark">✓</span> Modelos e folgas revisados</li><li><span class="check-mark">✓</span> Feriados e plantões conferidos</li><li><span class="check-mark">✓</span> Jornada e intervalos validados pelo DP</li></ul><button type="button" data-go="help" class="help-link">Abrir central de ajuda <span>→</span></button></div><div class="side-note"><b>Importante</b><p>A geração automática cria um rascunho. O RH/DP deve revisar jornadas, intervalos, cobertura e regras coletivas antes da publicação.</p></div></aside></div>`;
 document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.go)));
}function departments(){
 $('#page').innerHTML=`<div class="panel"><h3>Novo setor</h3><form id="dept-form" class="form-grid"><label>Nome do setor<input name="name" required></label><label>Modelo<select name="schedule_mode"><option value="alternada">Folgas alternadas</option><option value="propria">Escala própria</option></select></label><button>Adicionar setor</button></form></div>
 <div class="panel"><h3>Cobertura de fim de semana por setor</h3><p class="muted">Defina quantas pessoas precisam trabalhar em cada dia. Pode colocar 2, 3, 4 ou mais; sábado e domingo são configurados separadamente. Use zero quando não houver cobertura.</p>
 <div class="table-scroll"><table><thead><tr><th>Setor</th><th>Colaboradores ativos</th><th>Mínimo sábado</th><th>Mínimo domingo</th><th>Ação</th></tr></thead><tbody>${state.departments.map(d=>`<tr data-coverage-row="${d.id}"><td><strong>${esc(d.name)}</strong></td><td>${d.employee_count}</td><td><input class="coverage-saturday" type="number" min="0" max="99" step="1" value="${/dp/i.test(d.name)?0:Number(d.saturday_coverage??1)}" ${/dp/i.test(d.name)?'disabled':''}></td><td><input class="coverage-sunday" type="number" min="0" max="99" step="1" value="${/dp/i.test(d.name)?0:Number(d.sunday_coverage??1)}" ${/dp/i.test(d.name)?'disabled':''}></td><td><button type="button" class="save-coverage" ${canManage()?'':'disabled'}>Salvar</button></td></tr>`).join('')}</tbody></table></div><p class="muted">DP permanece com zero aos sábados e domingos. A configuração registra a necessidade de cobertura; a validação da escala apontará quando a equipe não comportar a quantidade definida.</p></div>
 <div class="panel"><h3>Setores cadastrados</h3><table><thead><tr><th>Setor</th><th>Modelo</th><th>Colaboradores ativos</th><th>Ação</th></tr></thead><tbody>${state.departments.map(d=>`<tr><td>${esc(d.name)}</td><td><span class="pill">${d.schedule_mode==='propria'?'Própria':'Alternada'}</span></td><td>${d.employee_count}</td><td>${canManage()?`<button type="button" class="danger-button delete-department" data-id="${d.id}" data-name="${esc(d.name)}">Excluir</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`;
 $('#dept-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/departments',{method:'POST',body:JSON.stringify(Object.fromEntries(f))});navigate('departments');}catch(x){alert(x.message);}};
 document.querySelectorAll('[data-coverage-row]').forEach(row=>row.querySelector('.save-coverage').onclick=async()=>{const saturday_coverage=Number(row.querySelector('.coverage-saturday').value),sunday_coverage=Number(row.querySelector('.coverage-sunday').value);if(!Number.isInteger(saturday_coverage)||!Number.isInteger(sunday_coverage)||saturday_coverage<0||sunday_coverage<0){alert('Informe quantidades inteiras iguais ou maiores que zero.');return;}try{await api('/departments/'+row.dataset.coverageRow+'/coverage',{method:'PATCH',body:JSON.stringify({saturday_coverage,sunday_coverage})});alert('Cobertura salva.');await loadBase();departments();}catch(x){alert(x.message);}});
 document.querySelectorAll('.delete-department').forEach(b=>b.onclick=async()=>{if(!confirm('Excluir o setor "'+b.dataset.name+'"? A exclusão só será permitida quando não houver colaboradores vinculados.'))return;try{await api('/departments/'+b.dataset.id,{method:'DELETE'});navigate('departments');}catch(x){alert(x.message);}});
}
function employees(){ $('#page').innerHTML=`<div class="panel"><h3>Novo colaborador</h3><form id="emp-form" class="form-grid"><label>Nome completo<input name="full_name" required></label><label>Setor<select name="department_id"><option value="">Sem setor</option>${state.departments.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label><label>Jornada semanal (h)<input name="weekly_hours" type="number" min="1" max="60" step="0.5" value="42"></label><label>Modelo do ciclo<select name="cycle_mode"><option value="alternada">Alternada por equipe</option><option value="individual">Individual por data</option></select></label><label>Início do ciclo individual<input name="cycle_start_date" type="date"></label><button>Cadastrar</button></form><p class="muted">No modelo individual, informe a data real de início do ciclo 5x2. No alternado, o sistema distribui os inícios entre os colaboradores da equipe.</p></div><div class="panel"><h3>Colaboradores e ciclos</h3><div class="table-scroll"><table><thead><tr><th>Nome / setor</th><th>Jornada</th><th>Modelo do ciclo</th><th>Data inicial individual</th><th>Status / ação</th></tr></thead><tbody>${state.employees.map(e=>`<tr data-employee-row="${e.id}"><td><strong>${esc(e.full_name)}</strong><br><small>${esc(e.department_name||'—')}</small></td><td>${e.weekly_hours?esc(e.weekly_hours)+'h':'—'}</td><td><select class="employee-cycle-mode"><option value="alternada" ${e.cycle_mode!=='individual'?'selected':''}>Alternada por equipe</option><option value="individual" ${e.cycle_mode==='individual'?'selected':''}>Individual por data</option></select></td><td><input class="employee-cycle-date" type="date" value="${e.cycle_start_date?String(e.cycle_start_date).slice(0,10):''}"></td><td><button type="button" class="save-cycle">Salvar</button> ${e.active?(canManage()?`<button type="button" class="danger-button delete-employee" data-id="${e.id}" data-name="${esc(e.full_name)}">Excluir</button>`:'—'):'<span class="pill">Inativo</span>'}</td></tr>`).join('')}</tbody></table></div>${state.employees.length?'':'<div class="empty">Nenhum colaborador cadastrado.</div>'}</div>`;$('#emp-form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.department_id=f.department_id||null;f.cycle_start_date=f.cycle_start_date||null;if(f.cycle_mode==='individual'&&!f.cycle_start_date){alert('Informe a data de início do ciclo individual.');return;}try{await api('/employees',{method:'POST',body:JSON.stringify(f)});navigate('employees');}catch(x){alert(x.message);}};document.querySelectorAll('[data-employee-row]').forEach(row=>row.querySelector('.save-cycle').onclick=async()=>{const mode=row.querySelector('.employee-cycle-mode').value,date=row.querySelector('.employee-cycle-date').value;if(mode==='individual'&&!date){alert('Informe a data de início do ciclo individual.');return;}try{await api('/employees/'+row.dataset.employeeRow,{method:'PATCH',body:JSON.stringify({cycle_mode:mode,cycle_start_date:date||null})});alert('Ciclo atualizado.');await loadBase();employees();}catch(x){alert(x.message);}});document.querySelectorAll('.delete-employee').forEach(b=>b.onclick=async()=>{if(!confirm('Excluir o colaborador "'+b.dataset.name+'"? Ele será desativado e continuará aparecendo no histórico das escalas.'))return;try{await api('/employees/'+b.dataset.id,{method:'DELETE'});navigate('employees');}catch(x){alert(x.message);}});}
async function schedules(){
  const root=$('#page');
  const selectedId = state.selectedSchedule || (state.schedules[0] && String(state.schedules[0].id)) || '';
  root.innerHTML=`
    <div class="panel">
      <div class="section-head"><div><h3>Períodos de escala</h3><p class="muted">Importe a planilha original revisada ou crie um período manualmente.</p></div><button id="import-planilha" type="button">Importar planilha oficial 5x2</button></div><p class="muted">Importa 27 colaboradores únicos, 837 marcações, horários por dia, 31 plantões financeiros e os feriados do período. Wellington é consolidado em um único cadastro.</p>
      <form id="sch-form" class="form-grid">
        <label>Nome da escala<input name="title" placeholder="Escala dezembro/2026" required></label>
        <label>Início<input name="start_date" type="date" required></label>
        <label>Fim<input name="end_date" type="date" required></label>
        <label>Jornada semanal (h)<input name="weekly_hours" type="number" value="42" min="1" max="60"></label>
        <button>Criar período</button>
      </form>
    </div>
    <div class="panel" id="template-library">
      <div class="section-head"><div><h3>Biblioteca de modelos 5x2</h3><p class="muted">Monte o ciclo uma vez e associe aos colaboradores. O modelo não altera escalas já criadas.</p></div><span class="pill">${state.templates.length} modelo(s)</span></div>
      <form id="template-form" class="form-grid">
        <input type="hidden" name="template_id">
        <label>Nome do modelo<input name="name" placeholder="Ex.: DP – 5x2" required></label>
        <label>Entrada<input name="start_time" type="time" value="08:00" required></label>
        <label>Saída<input name="end_time" type="time" value="17:00" required></label>
        <label>Intervalo (min)<input name="break_minutes" type="number" min="0" max="240" value="60" required></label>
        <label>Segunda<select name="d0"><option value="trabalho">Trabalho</option><option value="folga">Folga</option></select></label>
        <label>Terça<select name="d1"><option value="trabalho">Trabalho</option><option value="folga">Folga</option></select></label>
        <label>Quarta<select name="d2"><option value="trabalho">Trabalho</option><option value="folga">Folga</option></select></label>
        <label>Quinta<select name="d3"><option value="trabalho">Trabalho</option><option value="folga">Folga</option></select></label>
        <label>Sexta<select name="d4"><option value="trabalho">Trabalho</option><option value="folga">Folga</option></select></label>
        <label>Sábado<select name="d5"><option value="folga">Folga</option><option value="trabalho">Trabalho</option></select></label>
        <label>Domingo<select name="d6"><option value="folga">Folga</option><option value="trabalho">Trabalho</option></select></label>
        <label>Tipo de rodízio<select name="rotation_mode"><option value="fixed">Modelo fixo semanal</option><option value="weekend_2x2">Técnicos — duplas alternadas aos domingos</option><option value="progressive_2day">Folgas progressivas — avançam 2 dias por semana</option></select></label><label>Segunda-feira de referência<input name="rotation_anchor_date" type="date"></label><label>Observações<input name="notes" placeholder="Ex.: DP, horário administrativo"></label>
        <button type="submit">Salvar modelo</button><button type="button" id="template-reset" class="secondary-action">Limpar</button>
      </form>
      <p class="muted">A prévia abaixo mostra o ciclo semanal. Para salvar, o sistema exige 5 dias de trabalho e 2 folgas consecutivas.</p>
      <div id="template-preview" class="template-preview"></div>
      <div class="table-scroll"><table><thead><tr><th>Modelo</th><th>Jornada</th><th>Ciclo</th><th>Tipo</th><th>Associados</th><th>Ações</th></tr></thead><tbody id="template-rows">${state.templates.map(t=>`<tr><td><strong>${esc(t.name)}</strong></td><td>${String(t.start_time).slice(0,5)}–${String(t.end_time).slice(0,5)}<small>Intervalo ${t.break_minutes} min</small></td><td>${(t.cycle_days||[]).map((d,i)=>['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'][i]+': '+(d==='trabalho'?'Trab.':'Folga')).join(' · ')}</td><td>${t.rotation_mode==='weekend_2x2'?'Rodízio 2x2':t.rotation_mode==='progressive_2day'?'Folgas progressivas 5x2':'Fixo'}</td><td>${t.employee_count||0}</td><td><div class="row-actions"><button type="button" class="template-edit" data-id="${t.id}">Editar</button><button type="button" class="template-duplicate secondary-action" data-id="${t.id}">Duplicar</button><button type="button" class="template-delete danger-button" data-id="${t.id}">Arquivar</button></div></td></tr>`).join('')}</tbody></table></div>
      <h4>Associar modelo aos colaboradores</h4>
      <div class="toolbar"><label>Filtrar setor<select id="employee-template-dept-filter"><option value="">Todos os setores</option>${state.departments.map(d=>`<option value="${d.id}" ${/financeiro/i.test(d.name)?'selected':''}>${esc(d.name)}</option>`).join('')}</select></label><small class="muted">Financeiro aparece pelo cadastro do setor; escolha o modelo fixo e clique em Vincular.</small></div>
      <div class="table-scroll"><table><thead><tr><th>Colaborador</th><th>Setor</th><th>Modelo</th><th>Posição inicial das folgas</th><th>Ação</th></tr></thead><tbody>${state.employees.filter(e=>e.active).map(e=>`<tr data-template-dept="${e.department_id||''}"><td>${esc(e.full_name)}</td><td>${esc(e.department_name||'—')}</td><td><select class="employee-template" data-id="${e.id}"><option value="">Sem modelo vinculado</option>${state.templates.filter(t=>!['weekend_2x2','progressive_2day'].includes(t.rotation_mode)||/técnica externa/.test((e.department_name||'').trim().toLocaleLowerCase('pt-BR'))||((e.department_name||'').trim().toLocaleLowerCase('pt-BR')==='financeiro'&&t.rotation_mode==='progressive_2day')).map(t=>`<option value="${t.id}" data-rotation="${t.rotation_mode||'fixed'}" ${String(e.schedule_template_id||'')===String(t.id)?'selected':''}>${esc(t.name)}</option>`).join('')}</select></td><td><select class="employee-rotation-order" data-id="${e.id}" ${!/técnica externa|financeiro/i.test(e.department_name||'')?'disabled':''}><option value="">— Sem grupo</option>${[1,2,3,4].map(n=>`<option value="${n}" ${/técnica externa|financeiro/i.test(e.department_name||'')&&Number(e.weekend_rotation_order)===n?'selected':''}>Grupo ${n}</option>`).join('')}</select></td><td><button type="button" class="save-employee-template" data-id="${e.id}">Vincular</button></td></tr>`).join('')}</tbody></table><p id="employee-template-empty" class="empty" hidden>Nenhum colaborador ativo cadastrado neste setor. Confira o setor no cadastro de colaboradores.</p></div>
    </div>
    <div class="panel">
      <div class="export-hub"><div class="export-hub-heading"><div><h3>Exportar escala</h3><p>Gere arquivos prontos para compartilhar com as equipes, mantendo o padrão visual da escala.</p></div><span class="pill">Excel + PDF</span></div><div class="export-actions-large"><button id="export-sector-xls" type="button" class="export-choice export-choice-excel"><span class="export-choice-icon">▦</span><span class="export-choice-copy"><strong>EXPORTAR PARA EXCEL</strong><small>Uma aba para cada setor, com horários, folgas e cores.</small></span><b>Baixar Excel →</b></button><button id="export-sector-pdf" type="button" class="export-choice export-choice-pdf"><span class="export-choice-icon">▤</span><span class="export-choice-copy"><strong>GERAR PDF</strong><small>Relatório organizado por setor, pronto para imprimir ou enviar.</small></span><b>Gerar PDF →</b></button></div></div>
      <div class="toolbar schedule-toolbar">
        <label>Escala<select id="schedule-select"><option value="">Selecione um período</option>${state.schedules.map(s=>`<option value="${s.id}" ${String(s.id)===selectedId?'selected':''}>${esc(s.title)} · ${String(s.start_date).slice(0,10)}</option>`).join('')}</select></label>
        <label>Setor<select id="schedule-dept"><option value="">Todos os setores</option>${state.departments.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
        <label>Entrada padrão<input id="default-start" type="time" value="08:00"></label>
        <label>Saída padrão<input id="default-end" type="time" value="17:00"></label>
        <label>Intervalo (min)<input id="default-break" type="number" min="0" max="240" value="60"></label>
      </div>
      <div class="schedule-actions"><button id="fill-from-models" type="button" class="secondary-action">Preencher escala com modelos vinculados</button><button id="reset-schedule" type="button" class="danger-button">Resetar escala completa</button><small class="muted">O reset limpa somente as marcações do período selecionado. Os cadastros e modelos são preservados.</small></div>
      <div id="schedule-grid"><div class="empty">Selecione ou crie um período para montar a escala.</div></div>
    </div>
    <div class="panel">
      <h3>Períodos cadastrados</h3>
      <div class="table-scroll"><table><thead><tr><th>Nome</th><th>Período</th><th>Jornada</th><th>Colaboradores</th><th>Marcações</th><th>Status</th><th>Ação</th></tr></thead><tbody>${state.schedules.map(s=>`<tr><td>${esc(s.title)}</td><td>${String(s.start_date).slice(0,10)} a ${String(s.end_date).slice(0,10)}</td><td>${s.weekly_hours}h</td><td>${s.employees}</td><td>${s.assignments}</td><td><span class="status-pill status-${s.status||'rascunho'}">${s.status==='publicada'?'Publicada':s.status==='arquivada'?'Arquivada':'Rascunho'}</span></td><td>${canManage()?`<div class="row-actions">${s.status==='rascunho'?`<button type="button" class="publish-schedule" data-id="${s.id}" data-title="${esc(s.title)}">Publicar</button>`:s.status==='publicada'?`<button type="button" class="secondary-action draft-schedule" data-id="${s.id}" data-title="${esc(s.title)}">Voltar p/ rascunho</button>`:''}<button type="button" class="danger-button delete-schedule" data-id="${s.id}" data-title="${esc(s.title)}">Excluir</button></div>`:'—'}</td></tr>`).join('')}</tbody></table></div>
    </div>`;
  $('#import-planilha').onclick=async()=>{if(!confirm('Importar a planilha original? Serão cadastrados 27 colaboradores únicos, 837 marcações, 31 plantões financeiros e os feriados de 25/12 e 01/01.'))return;try{const result=await api('/schedules/import-planilha',{method:'POST',body:JSON.stringify({})});state.selectedSchedule=String(result.schedule.id);await loadBase();alert('Importação concluída: '+result.employees+' colaboradores, '+result.assignments+' marcações e '+(result.finance_plantao||0)+' plantões financeiros.\n\nPENDÊNCIAS PARA CONFERIR COM O RH:\n'+(result.warnings||[]).map((w,i)=>(i+1)+'. '+w).join('\n\n'));schedules();}catch(err){alert(err.message);}};
  $('#sch-form').onsubmit=async e=>{
    e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
    if(f.end_date<f.start_date){alert('A data final precisa ser igual ou posterior à inicial.');return;}
    try{const created=await api('/schedules',{method:'POST',body:JSON.stringify(f)});state.selectedSchedule=String(created.id);await loadBase();schedules();}
    catch(x){alert(x.message);}
  };
  $('#schedule-select').onchange=()=>{state.selectedSchedule=$('#schedule-select').value;renderScheduleGrid();};
  $('#schedule-dept').onchange=renderScheduleGrid;
  $('#export-sector-xls').onclick=()=>exportScheduleByDepartment($('#schedule-select').value);$('#export-sector-pdf').onclick=()=>exportSchedulePdfByDepartment($('#schedule-select').value);
  document.querySelectorAll('.publish-schedule').forEach(b=>b.onclick=async()=>{if(!confirm('Publicar a escala "'+b.dataset.title+'"? Confirme que o RH revisou os horários, folgas, extras, feriados e pendências.'))return;try{await api('/schedules/'+b.dataset.id+'/status',{method:'PATCH',body:JSON.stringify({status:'publicada',confirm:true})});await loadBase();schedules();}catch(x){alert(x.message);}});document.querySelectorAll('.draft-schedule').forEach(b=>b.onclick=async()=>{if(!confirm('Voltar a escala "'+b.dataset.title+'" para rascunho? Ela deixará de aparecer como publicada.'))return;try{await api('/schedules/'+b.dataset.id+'/status',{method:'PATCH',body:JSON.stringify({status:'rascunho',confirm:true})});await loadBase();schedules();}catch(x){alert(x.message);}});document.querySelectorAll('.delete-schedule').forEach(b=>b.onclick=async()=>{if(!confirm('Excluir a escala "'+b.dataset.title+'" e TODAS as marcações vinculadas? Esta ação não pode ser desfeita.'))return;try{await api('/schedules/'+b.dataset.id,{method:'DELETE'});if(String(state.selectedSchedule)===String(b.dataset.id))state.selectedSchedule='';await loadBase();schedules();}catch(x){alert(x.message);}});
  const deptFilter=$('#employee-template-dept-filter');if(deptFilter){const applyTemplateFilter=()=>{let visible=0;document.querySelectorAll('[data-template-dept]').forEach(row=>{const show=!deptFilter.value||row.dataset.templateDept===deptFilter.value;row.style.display=show?'':'none';if(show)visible++;});const empty=$('#employee-template-empty');if(empty)empty.hidden=visible>0;};deptFilter.onchange=applyTemplateFilter;applyTemplateFilter();}
  bindTemplateLibrary();
  await renderScheduleGrid();
  applyScheduleView();
}
function applyScheduleView(){
  const host=$('#schedule-grid');if(!host)return;
  const view=state.scheduleView||'calendar';
  const tabs=[['calendar','Escala'],['schedule-weekly','Conferência semanal'],['schedule-rules','Regras e pendências'],['schedule-conflicts','Conflitos de cobertura']];
  let nav=host.querySelector('.schedule-view-tabs');
  if(!nav){nav=document.createElement('div');nav.className='schedule-view-tabs';host.prepend(nav);}
  nav.innerHTML=tabs.map(([key,label])=>'<button type="button" class="'+(view===key?'active':'secondary-action')+'" data-schedule-view="'+key+'">'+label+'</button>').join('');
  nav.querySelectorAll('[data-schedule-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.scheduleView==='calendar'?'schedules':b.dataset.scheduleView));
  const matrix=host.querySelector('.grid-summary'),table=host.querySelector('.schedule-grid-scroll'),actions=host.querySelector('.schedule-actions');
  [matrix,table,actions].forEach(el=>{if(el)el.classList.toggle('hidden',view!=='calendar');});
  let diagnostics=host.querySelector('#schedule-diagnostics');
  if(!diagnostics){diagnostics=document.createElement('div');diagnostics.id='schedule-diagnostics';host.append(diagnostics);}
  if(view==='calendar'){diagnostics.classList.add('hidden');diagnostics.innerHTML='';return;}
  const data=state.scheduleDiagnostics||{};
  diagnostics.classList.remove('hidden');
  diagnostics.innerHTML=view==='schedule-weekly'?(data.auditHtml||''):view==='schedule-rules'?(data.rulesHtml||''):(data.conflictsHtml||'');
}
function bindTemplateLibrary(){
 const form=$('#template-form');if(!form)return;
 const days=['d0','d1','d2','d3','d4','d5','d6'];
 const preview=()=>{const values=days.map(k=>form.elements[k].value);const host=$('#template-preview');host.innerHTML='<div class="template-week">'+values.map((v,i)=>'<div class="'+v+'"><small>'+['SEG','TER','QUA','QUI','SEX','SÁB','DOM'][i]+'</small><strong>'+(v==='trabalho'?'TRABALHO':'FOLGA')+'</strong></div>').join('')+'</div>';};
 days.forEach(k=>form.elements[k].addEventListener('change',preview));preview();
 const reset=()=>{form.reset();form.elements.template_id.value='';form.querySelector('button[type=submit]').textContent='Salvar modelo';preview();};
 $('#template-reset').onclick=reset;
 form.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));const cycle_days=days.map(k=>data[k]);if(cycle_days.filter(x=>x==='trabalho').length!==5||cycle_days.filter(x=>x==='folga').length!==2){alert('Escolha exatamente 5 dias de trabalho e 2 dias de folga.');return;}const off=cycle_days.map((v,i)=>v==='folga'?i:-1).filter(i=>i>=0);const consecutive=off.length===2&&((off[1]-off[0]===1)||(off[0]===0&&off[1]===6));if(!consecutive){alert('As duas folgas precisam ser consecutivas no ciclo, inclusive domingo + segunda.');return;}const body={name:data.name,start_time:data.start_time,end_time:data.end_time,break_minutes:Number(data.break_minutes),notes:data.notes,cycle_days,rotation_mode:data.rotation_mode||'fixed',rotation_anchor_date:data.rotation_anchor_date||null};try{if(data.template_id)await api('/schedule-templates/'+data.template_id,{method:'PATCH',body:JSON.stringify(body)});else await api('/schedule-templates',{method:'POST',body:JSON.stringify(body)});await loadBase();schedules();}catch(err){alert(err.message);}};
 document.querySelectorAll('.template-edit').forEach(b=>b.onclick=()=>{const t=state.templates.find(x=>String(x.id)===b.dataset.id);if(!t)return;form.elements.template_id.value=t.id;form.elements.name.value=t.name;form.elements.start_time.value=String(t.start_time).slice(0,5);form.elements.end_time.value=String(t.end_time).slice(0,5);form.elements.break_minutes.value=t.break_minutes;form.elements.notes.value=t.notes||'';form.elements.rotation_mode.value=t.rotation_mode||'fixed';form.elements.rotation_anchor_date.value=t.rotation_anchor_date?String(t.rotation_anchor_date).slice(0,10):'';(t.cycle_days||[]).forEach((v,i)=>form.elements[days[i]].value=v);form.querySelector('button[type=submit]').textContent='Atualizar modelo';preview();form.scrollIntoView({behavior:'smooth',block:'center'});});
 document.querySelectorAll('.template-duplicate').forEach(b=>b.onclick=()=>{const t=state.templates.find(x=>String(x.id)===b.dataset.id);if(!t)return;form.reset();form.elements.template_id.value='';form.elements.name.value=t.name+' (cópia)';form.elements.start_time.value=String(t.start_time).slice(0,5);form.elements.end_time.value=String(t.end_time).slice(0,5);form.elements.break_minutes.value=t.break_minutes;form.elements.notes.value=t.notes||'';(t.cycle_days||[]).forEach((v,i)=>form.elements[days[i]].value=v);preview();form.scrollIntoView({behavior:'smooth',block:'center'});});
 document.querySelectorAll('.template-delete').forEach(b=>b.onclick=async()=>{const t=state.templates.find(x=>String(x.id)===b.dataset.id);if(!t||!confirm('Arquivar o modelo '+t.name+'? O histórico será preservado.'))return;try{await api('/schedule-templates/'+t.id,{method:'DELETE'});await loadBase();schedules();}catch(err){alert(err.message);}});
 document.querySelectorAll('.save-employee-template').forEach(b=>b.onclick=async()=>{const sel=document.querySelector('.employee-template[data-id="'+b.dataset.id+'"]');const pos=document.querySelector('.employee-rotation-order[data-id="'+b.dataset.id+'"]');const rotationMode=sel.selectedOptions[0]?.dataset.rotation||'fixed';const isFinance=/financeiro/i.test(state.employees.find(e=>String(e.id)===b.dataset.id)?.department_name||'');const needsPosition=['weekend_2x2','progressive_2day'].includes(rotationMode)&&!isFinance;const rotationOrder=pos&&!pos.disabled&&pos.value?Number(pos.value):null;if(needsPosition&&!rotationOrder){alert('Para o rodízio técnico, defina uma posição única de 1 a 4.');return;}if(isFinance&&!rotationOrder){alert('Defina o grupo de domingo do Financeiro (1 a 4).');return;}try{await api('/employees/'+b.dataset.id+'/template',{method:'PATCH',body:JSON.stringify({schedule_template_id:sel.value?Number(sel.value):null,weekend_rotation_order:rotationOrder})});alert('Modelo vinculado ao colaborador.');await loadBase();schedules();}catch(err){alert(err.message);}});
}

async function renderScheduleGrid(){
  const host=$('#schedule-grid');if(!host)return;
  const id=$('#schedule-select').value;
  if(!id){host.innerHTML='<div class="empty">Selecione ou crie um período para montar a escala.</div>';return;}
  const schedule=state.schedules.find(s=>String(s.id)===String(id));
  if(!schedule){host.innerHTML='<div class="empty">Período não encontrado.</div>';return;}
  host.innerHTML='<p class="muted">Carregando colaboradores e marcações...</p>';
  try{
    const [assignments,validation]=await Promise.all([api('/schedules/'+id+'/assignments'),api('/schedules/'+id+'/validation')]);
    const deptId=$('#schedule-dept').value;
    const people=state.employees.filter(e=>e.active && (!deptId || String(e.department_id)===deptId));
    const dates=[];
    const from=new Date(String(schedule.start_date).slice(0,10)+'T12:00:00');
    const to=new Date(String(schedule.end_date).slice(0,10)+'T12:00:00');
    for(let d=new Date(from);d<=to;d.setDate(d.getDate()+1))dates.push(new Date(d));
    if(dates.length>62){host.innerHTML='<div class="warning">Este editor mostra até 62 dias por vez. Divida o período em escalas menores para facilitar a conferência.</div>';return;}
    if(!people.length){host.innerHTML='<div class="empty">Não há colaboradores ativos neste filtro. Cadastre ou ative colaboradores primeiro.</div>';return;}
    const map=new Map(assignments.map(a=>[a.employee_id+'|'+String(a.work_date).slice(0,10),a]));
    const holidaySet=new Set(state.holidays.map(h=>String(h.holiday_date).slice(0,10)));
    const weekMap=new Map();
    dates.forEach(d=>{const monday=new Date(d);monday.setDate(monday.getDate()-((monday.getDay()+6)%7));const key=monday.toISOString().slice(0,10);if(!weekMap.has(key))weekMap.set(key,[]);weekMap.get(key).push(d);});
    const auditRows=[];
    for(const p of people){
      for(const [weekStart,weekDates] of weekMap){
        const dayRows=weekDates.map(d=>map.get(p.id+'|'+d.toISOString().slice(0,10))).filter(a=>a&&['trabalho','extra','plantao'].includes(a.day_type));
        const missing=dayRows.filter(a=>!a.start_time||!a.end_time).length;
        const hours=dayRows.reduce((sum,a)=>{if(!a.start_time||!a.end_time)return sum;const mins=t=>{const v=String(t).split(':').map(Number);return v[0]*60+(v[1]||0);};let span=mins(a.end_time)-mins(a.start_time);if(span<0)span+=1440;return sum+Math.max(0,span-(a.break_minutes||0))/60;},0);
        const days=dayRows.length, partial=weekDates.length<7, holidayCount=weekDates.filter(d=>holidaySet.has(d.toISOString().slice(0,10))).length;
        const target=Number(p.weekly_hours||schedule.weekly_hours||42);
        let alert='';
        if(missing)alert='Horário pendente em '+missing+' dia(s)';
        else if(days>5)alert='Mais de 5 dias trabalhados';
        else if(!partial&&!holidayCount&&days<5)alert='Menos de 5 dias trabalhados';
        else if(!partial&&!holidayCount&&days===5&&hours>target)alert='Acima da meta de '+target+'h';
        else if(!partial&&!holidayCount&&days===5&&hours<target)alert='Abaixo da meta: '+hours.toFixed(1)+'h / '+target+'h';
        if(alert)auditRows.push({name:p.full_name,dept:p.department_name||'',week:weekStart,days,hours:hours.toFixed(1),target,alert});
      }
    }
    const auditHtml=`<div class="panel weekly-audit"><div class="section-head"><div><h3>Conferência semanal</h3><p class="muted">Horas calculadas a partir dos horários cadastrados, descontando o intervalo.</p></div><span class="pill">${auditRows.length} alerta(s)</span></div>${auditRows.length?`<div class="table-scroll"><table class="audit-table"><thead><tr><th>Colaborador</th><th>Semana</th><th>Dias</th><th>Horas</th><th>Meta</th><th>Conferência</th></tr></thead><tbody>${auditRows.map(x=>`<tr><td><strong>${esc(x.name)}</strong><small>${esc(x.dept)}</small></td><td>${x.week}</td><td>${x.days}</td><td>${x.hours}h</td><td>${x.target}h</td><td class="audit-warning">${esc(x.alert)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="success-text">Nenhum alerta nas semanas completas com horários confirmados.</p>'}</div>`;
        const rulesHtml=`<div class="panel"><div class="section-head"><div><h3>Regras e pendências</h3><p class="muted">Avisos do calendário e regras do RH.</p></div><span class="pill">${validation.warnings.length} pendência(s)</span></div><div class="warning">Escala em rascunho: resolva os conflitos e confirme os horários pendentes antes de publicar.</div><h4>Pendências</h4><ul>${validation.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul><details><summary>Ver rodízio diário do Financeiro (${validation.finance_plantao.length} dias)</summary><div class="table-scroll"><table><thead><tr><th>Data</th><th>Responsável</th><th>Observação</th></tr></thead><tbody>${validation.finance_plantao.map(x=>`<tr><td>${x.date}</td><td>${esc(x.employee)}</td><td>${esc(x.observation)}</td></tr>`).join('')}</tbody></table></div></details></div>`;
    const conflictsHtml=`<div class="panel"><div class="section-head"><div><h3>Conflitos de cobertura</h3><p class="muted">Dias e equipes que precisam de ajuste.</p></div><span class="pill">${validation.coverage_conflicts.length} conflito(s)</span></div>${validation.coverage_conflicts.length?`<div class="table-scroll"><table><thead><tr><th>Data</th><th>Colaborador</th><th>Equipe</th><th>Problema</th></tr></thead><tbody>${validation.coverage_conflicts.map(c=>`<tr><td>${c.date}</td><td>${esc(c.employee)}</td><td>${esc(c.area)}</td><td class="audit-warning">${esc(c.issue)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="success-text">Nenhum conflito de cobertura identificado.</p>'}</div>`;
    state.scheduleDiagnostics={auditHtml,rulesHtml,conflictsHtml};
    const dateLabel=d=>d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
    const weekday=d=>['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d.getDay()];
    host.innerHTML=`
      <div class="grid-summary"><span><b>${people.length}</b> colaboradores</span><span><b>${dates.length}</b> dias no período</span><div class="schedule-legend"><span class="legend-chip trabalho">Trabalhado</span><span class="legend-chip folga">Folga</span><span class="legend-chip extra">Extra</span><span class="legend-chip plantao">Plantão</span><span class="legend-chip feriado">Feriado</span><span class="legend-chip falta">Falta</span><span class="legend-chip atestado">Atestado</span><span class="legend-chip ferias">Férias</span><span class="legend-chip pendente">Pendente</span></div></div>
      <div class="table-scroll schedule-grid-scroll"><table class="schedule-matrix"><thead><tr><th class="sticky-name">Colaborador / setor</th>${dates.map(d=>`<th class="${d.getDay()===0||d.getDay()===6?'weekend':''}">${weekday(d)}<br>${dateLabel(d)}</th>`).join('')}</tr></thead><tbody>
      ${people.map(p=>`<tr><th class="sticky-name person-cell"><strong>${esc(p.full_name)}</strong><small>${esc(p.department_name||'Sem setor')}</small><button type="button" class="reset-person danger-button" data-employee="${p.id}" data-name="${esc(p.full_name)}">Resetar colaborador</button></th>${dates.map(d=>{
        const date=d.toISOString().slice(0,10),a=map.get(p.id+'|'+date),value=a?a.day_type:'';
        const shift=a?.start_time&&a?.end_time?`${String(a.start_time).slice(0,5)}–${String(a.end_time).slice(0,5)}`:''; return `<td><div class="schedule-cell"><select class="day-select ${value||'unset'}" data-employee="${p.id}" data-date="${date}" data-initial="${value}" aria-label="${esc(p.full_name)} em ${date}" title="${esc(a?.notes||'')}"><option value="" ${!value?'selected':''}>—</option><option value="trabalho" ${value==='trabalho'?'selected':''}>Trabalho</option><option value="folga" ${value==='folga'?'selected':''}>Folga</option><option value="feriado" ${value==='feriado'?'selected':''}>Feriado</option><option value="extra" ${value==='extra'?'selected':''}>Extra</option><option value="ferias" ${value==='ferias'?'selected':''}>Férias</option><option value="plantao" ${value==='plantao'?'selected':''}>Plantão</option><option value="pendente" ${value==='pendente'?'selected':''}>Pendente</option><option value="falta" ${value==='falta'?'selected':''}>Falta</option><option value="atestado" ${value==='atestado'?'selected':''}>Atestado</option></select>${shift?`<small class="shift-time">${shift}</small>`:value==='trabalho'||value==='extra'?'<small class="shift-time pending">Horário pendente</small>':''}</div></td>`;
      }).join('')}</tr>`).join('')}
      </tbody></table></div>
      <div class="schedule-actions"><span class="muted">Escolha “—” em uma célula já preenchida para remover aquela marcação.</span><button id="save-grid">Salvar alterações</button></div>
      <div id="schedule-diagnostics" class="hidden"></div>
    `;
    $('#reset-schedule').onclick=async()=>{const scheduleId=$('#schedule-select')?.value;if(!scheduleId){alert('Selecione uma escala antes de resetar.');return;}if(!confirm('RESETAR TODA A ESCALA deste período? Todas as marcações serão apagadas e as células ficarão em branco (—). Cadastros, modelos e outros períodos serão preservados.'))return;const b=$('#reset-schedule');b.disabled=true;b.textContent='Resetando...';try{const result=await api('/schedules/'+scheduleId+'/reset',{method:'POST',body:JSON.stringify({confirm:true})});state.selectedSchedule=String(scheduleId);await loadBase();await renderScheduleGrid();alert(result.deleted+' marcações removidas. A escala ficou em branco.');}catch(err){alert('Não foi possível resetar a escala: '+err.message);b.disabled=false;b.textContent='Resetar escala completa';}};
    host.querySelectorAll('.reset-person').forEach(b=>b.onclick=async()=>{if(!confirm('Resetar somente a escala de '+b.dataset.name+' neste período? As marcações dos demais colaboradores não serão alteradas.'))return;b.disabled=true;b.textContent='Limpando...';try{const result=await api('/schedules/'+id+'/reset',{method:'POST',body:JSON.stringify({confirm:true,employee_id:Number(b.dataset.employee)})});alert(result.deleted+' marcações removidas de '+b.dataset.name+'.');await loadBase();await renderScheduleGrid();}catch(err){alert(err.message);b.disabled=false;b.textContent='Resetar colaborador';}});
    host.querySelectorAll('.day-select').forEach(sel=>sel.addEventListener('change',()=>{sel.className='day-select '+(sel.value||'unset');}));
    $('#save-grid').onclick=async()=>{
      const all=Array.from(host.querySelectorAll('.day-select'));
      const payload=all.filter(sel=>sel.value).map(sel=>{
        const old=map.get(sel.dataset.employee+'|'+sel.dataset.date);
        const changed=sel.dataset.initial!==sel.value;
        return {employee_id:Number(sel.dataset.employee),work_date:sel.dataset.date,day_type:sel.value,
          start_time:old&&!changed?old.start_time:($('#default-start').value||'08:00'),
          end_time:old&&!changed?old.end_time:($('#default-end').value||'17:00'),
          break_minutes:old?.break_minutes??Number($('#default-break').value||60)};
      });
      const cleared=assignments.filter(item=>
        people.some(person=>String(person.id)===String(item.employee_id)) &&
        dates.some(date=>date.toISOString().slice(0,10)===String(item.work_date).slice(0,10)) &&
        !payload.some(row=>row.employee_id===Number(item.employee_id)&&row.work_date===String(item.work_date).slice(0,10))
      );
      cleared.forEach(item=>payload.push({employee_id:Number(item.employee_id),work_date:String(item.work_date).slice(0,10),day_type:'remover'}));
      if(!payload.length){alert('Não há marcações para salvar.');return;}
      const saveButton=$('#save-grid');
      saveButton.disabled=true;
      saveButton.textContent='Salvando '+payload.length+' marcações...';
      const verifySaved=async()=>{
        const stored=await api('/schedules/'+id+'/assignments');
        const storedMap=new Map(stored.map(row=>[Number(row.employee_id)+'|'+String(row.work_date).slice(0,10),row]));
        return payload.every(item=>{
          const key=item.employee_id+'|'+item.work_date, row=storedMap.get(key);
          if(item.day_type==='remover')return !row;
          return !!row && row.day_type===item.day_type &&
            (['trabalho','extra','plantao'].includes(item.day_type)
              ? String(row.start_time).slice(0,5)===String(item.start_time).slice(0,5) &&
                String(row.end_time).slice(0,5)===String(item.end_time).slice(0,5) &&
                Number(row.break_minutes)===Number(item.break_minutes)
              : true);
        });
      };
      try{
        let result;
        try{
          result=await api('/schedules/'+id+'/assignments/bulk',{method:'POST',body:JSON.stringify({assignments:payload})});
        }catch(saveError){
          if(await verifySaved()){
            await loadBase();await renderScheduleGrid();
            alert('Gravação localizada e conferida no banco após uma falha de comunicação. '+payload.length+' operações estão persistidas.');
            return;
          }
          throw saveError;
        }
        if(result.saved!==payload.length||result.confirmed!==true)throw new Error('O servidor não confirmou todas as marcações.');
        if(!(await verifySaved()))throw new Error('A conferência após salvar encontrou diferenças. Não saia desta tela; revise e tente salvar novamente.');
        await loadBase();await renderScheduleGrid();
        alert('Salvamento confirmado e conferido no banco de dados: '+result.written+' marcações gravadas e '+result.removed+' removidas.');
      }catch(err){
        alert('A gravação não foi confirmada integralmente. Suas alterações continuam na tela; não feche esta página.\n\n'+err.message);
        saveButton.disabled=false;saveButton.textContent='Salvar alterações';
      }
    };
    host.querySelectorAll('.day-select').forEach(sel=>{const a=map.get(sel.dataset.employee+'|'+sel.dataset.date);sel.dataset.initial=a?a.day_type:'';});
    applyScheduleView();
  }catch(e){host.innerHTML='<div class="warning">'+esc(e.message)+'</div>';}
}

function holidays(){ $('#page').innerHTML=`<div class="panel"><h3>Cadastrar feriado</h3><form id="hol-form" class="form-grid"><label>Data<input name="holiday_date" type="date" required></label><label>Descrição<input name="title" required placeholder="Feriado municipal"></label><button>Salvar feriado</button></form></div><div class="panel"><h3>Feriados</h3><table><thead><tr><th>Data</th><th>Descrição</th></tr></thead><tbody>${state.holidays.map(h=>`<tr><td>${String(h.holiday_date).slice(0,10)}</td><td>${esc(h.title)}</td></tr>`).join('')}</tbody></table>${state.holidays.length?'':'<div class="empty">Nenhum feriado cadastrado.</div>'}</div>`;$('#hol-form').onsubmit=async e=>{e.preventDefault();try{await api('/holidays',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});navigate('holidays');}catch(x){alert(x.message);}};}
function xmlEscape(value){
  return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function excelColumnName(index){
  let name='';let n=index+1;
  while(n){const rem=(n-1)%26;name=String.fromCharCode(65+rem)+name;n=Math.floor((n-1)/26);}
  return name;
}
function excelCell(value, style=''){
  return '<Cell'+(style?' ss:StyleID="'+style+'"':'')+'><Data ss:Type="String">'+xmlEscape(value)+'</Data></Cell>';
}
async function exportScheduleByDepartment(scheduleId){
  if(!scheduleId){alert('Selecione um período de escala antes de exportar.');return;}
  const button=$('#export-sector-xls');
  const oldLabel=button?.textContent;
  if(button){button.disabled=true;button.textContent='Preparando Excel...';}
  try{
    const [assignments]=await Promise.all([api('/schedules/'+scheduleId+'/assignments')]);
    const schedule=state.schedules.find(s=>String(s.id)===String(scheduleId));
    if(!schedule)throw new Error('Período de escala não encontrado.');
    const active=state.employees.filter(e=>e.active);
    const groups=new Map();
    for(const person of active){
      const sector=person.department_name||'Sem setor';
      if(!groups.has(sector))groups.set(sector,[]);
      groups.get(sector).push(person);
    }
    if(!groups.size)throw new Error('Não há colaboradores ativos para exportar.');
    const start=new Date(String(schedule.start_date).slice(0,10)+'T12:00:00');
    const end=new Date(String(schedule.end_date).slice(0,10)+'T12:00:00');
    const dates=[];
    for(let d=new Date(start);d<=end;d.setDate(d.getDate()+1))dates.push(new Date(d));
    if(dates.length>62)throw new Error('O período ultrapassa 62 dias. Divida a escala antes de exportar.');
    const map=new Map(assignments.map(a=>[String(a.employee_id)+'|'+String(a.work_date).slice(0,10),a]));
    const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
    const labels={trabalho:'TRABALHADO',folga:'FOLGA',feriado:'FERIADO',extra:'EXTRA',ferias:'FÉRIAS',plantao:'PLANTÃO',pendente:'PENDENTE',falta:'FALTA',atestado:'ATESTADO'};
    const usedNames=new Set();
    const sheets=[];
    for(const [sector,people] of groups){
      let sheetName=sector.replace(/[\\/?*\[\]:]/g,' ').trim().slice(0,31)||'Setor';
      const base=sheetName;let suffix=2;
      while(usedNames.has(sheetName)){sheetName=(base.slice(0,27)+' '+suffix++).slice(0,31);}
      usedNames.add(sheetName);
      const rows=[];
      rows.push('<Row><Cell ss:StyleID="Title" ss:MergeAcross="'+dates.length+'"><Data ss:Type="String">'+xmlEscape('SEM LIMITE TELECOM · '+sector)+'</Data></Cell></Row>');
      rows.push('<Row><Cell ss:StyleID="Meta" ss:MergeAcross="'+dates.length+'"><Data ss:Type="String">'+xmlEscape('Escala: '+schedule.title+' | Período: '+String(schedule.start_date).slice(0,10)+' a '+String(schedule.end_date).slice(0,10))+'</Data></Cell></Row>');
      rows.push('<Row>'+excelCell('COLABORADOR','Header')+dates.map(d=>excelCell(weekdays[d.getDay()]+'\\n'+d.toLocaleDateString('pt-BR'),'Header')).join('')+'</Row>');
      for(const person of people.sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR'))){
        const cells=[excelCell(person.full_name,'Employee')];
        for(const d of dates){
          const date=d.toISOString().slice(0,10);
          const a=map.get(String(person.id)+'|'+date);
          const shortLabels={trabalho:'TRABALHO',folga:'FOLGA',feriado:'FERIADO',extra:'EXTRA',ferias:'FÉRIAS',plantao:'PLANTÃO',pendente:'PENDENTE',falta:'FALTA',atestado:'ATESTADO'};
          let value=a?(shortLabels[a.day_type]||String(a.day_type).toUpperCase()):'—';
          if(a?.start_time&&a?.end_time)value+='\\n'+String(a.start_time).slice(0,5)+'–'+String(a.end_time).slice(0,5);
          cells.push(excelCell(value,a?'Day_'+a.day_type:'Empty'));
        }
        rows.push('<Row>'+cells.join('')+'</Row>');
      }
      const columns='<Column ss:Width="155"/>'+dates.map(()=>'<Column ss:Width="82"/>').join('');
      sheets.push('<Worksheet ss:Name="'+xmlEscape(sheetName)+'"><Table>'+columns+rows.join('')+'</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><PageSetup><Layout x:Orientation="Landscape"/></PageSetup><FitToPage/><Print><ValidPrinterInfo/><HorizontalResolution>600</HorizontalResolution><VerticalResolution>600</VerticalResolution><FitWidth>1</FitWidth><FitHeight>0</FitHeight></Print><FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane><SplitVertical>1</SplitVertical><LeftColumnRightPane>1</LeftColumnRightPane><ActivePane>0</ActivePane></WorksheetOptions></Worksheet>');
    }
    const xml='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:FontName="Arial" ss:Size="9" ss:Color="#26364A"/></Style><Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="16" ss:Color="#123B70"/></Style><Style ss:ID="Meta"><Alignment ss:Vertical="Center"/><Font ss:Size="9" ss:Color="#617187"/></Style><Style ss:ID="Header"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#EAF2FB" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Size="8" ss:Color="#174D7E"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B8C9DA"/></Borders></Style><Style ss:ID="Employee"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:Bold="1" ss:Size="9" ss:Color="#173B63"/></Style><Style ss:ID="Empty"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Font ss:Size="8" ss:Color="#9AA4B2"/></Style><Style ss:ID="Day_trabalho"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#D9EAD3" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#274E13" ss:Bold="1"/></Style><Style ss:ID="Day_folga"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#FFF2CC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#7F6000" ss:Bold="1"/></Style><Style ss:ID="Day_extra"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#FCE4D6" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#9C3A00" ss:Bold="1"/></Style><Style ss:ID="Day_plantao"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#DDEBF7" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#1F4E79" ss:Bold="1"/></Style><Style ss:ID="Day_feriado"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#E7E6E6" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#595959" ss:Bold="1"/></Style><Style ss:ID="Day_falta"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#F4CCCC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#990000" ss:Bold="1"/></Style><Style ss:ID="Day_atestado"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#E4DFEC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#604A7B" ss:Bold="1"/></Style><Style ss:ID="Day_ferias"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#E4DFEC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#604A7B" ss:Bold="1"/></Style><Style ss:ID="Day_pendente"><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/><Interior ss:Color="#FFF2CC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#FFFFFF"/></Borders><Font ss:Color="#7F6000" ss:Bold="1"/></Style></Styles>'+sheets.join('')+'</Workbook>';
    const blob=new Blob(['\ufeff',xml],{type:'application/vnd.ms-excel;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download='Escalas_por_Setor_'+String(schedule.start_date).slice(0,10)+'_a_'+String(schedule.end_date).slice(0,10)+'.xls';
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    alert('Arquivo Excel gerado com '+sheets.length+' abas, uma para cada setor/equipe.');
  }catch(error){alert(error.message||'Não foi possível exportar as escalas.');}
  finally{if(button){button.disabled=false;button.textContent=oldLabel||'Baixar Excel (.xls)';}}
}



async function exportSchedulePdfByDepartment(scheduleId){
  if(!scheduleId){alert('Selecione um período de escala antes de gerar o PDF.');return;}
  const button=$('#export-sector-pdf'),oldLabel=button?.querySelector('b')?.textContent;
  let printWindow=null;
  try{
    printWindow=window.open('','_blank');
    if(!printWindow)throw new Error('O navegador bloqueou a janela do PDF. Permita pop-ups para este sistema e tente novamente.');
    if(button){button.disabled=true;button.querySelector('b').textContent='Preparando PDF...';}
    const assignments=await api('/schedules/'+scheduleId+'/assignments');
    const schedule=state.schedules.find(s=>String(s.id)===String(scheduleId));
    if(!schedule)throw new Error('Período de escala não encontrado.');
    const groups=new Map();
    state.employees.filter(e=>e.active).forEach(person=>{
      const sector=person.department_name||'Sem setor';
      if(!groups.has(sector))groups.set(sector,[]);
      groups.get(sector).push(person);
    });
    if(!groups.size)throw new Error('Não há colaboradores ativos para exportar.');
    const start=new Date(String(schedule.start_date).slice(0,10)+'T12:00:00');
    const end=new Date(String(schedule.end_date).slice(0,10)+'T12:00:00');
    const dates=[];for(let d=new Date(start);d<=end;d.setDate(d.getDate()+1))dates.push(new Date(d));
    if(dates.length>62)throw new Error('O período ultrapassa 62 dias. Divida a escala antes de exportar.');
    const map=new Map(assignments.map(a=>[String(a.employee_id)+'|'+String(a.work_date).slice(0,10),a]));
    const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
    const labels={trabalho:'TRABALHO',folga:'FOLGA',feriado:'FERIADO',extra:'EXTRA',ferias:'FÉRIAS',plantao:'PLANTÃO',pendente:'PENDENTE',falta:'FALTA',atestado:'ATESTADO'};
    const sections=[];
    for(const [sector,people] of groups){
      const rows=people.sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR')).map(person=>{
        const cells=dates.map(d=>{
          const date=d.toISOString().slice(0,10),a=map.get(String(person.id)+'|'+date);
          const kind=a?.day_type||'vazio',label=a?(labels[kind]||String(kind).toUpperCase()):'—';
          const time=a?.start_time&&a?.end_time?'<small>'+String(a.start_time).slice(0,5)+'–'+String(a.end_time).slice(0,5)+'</small>':'';
          return '<td class="day '+kind+'"><b>'+label+'</b>'+time+'</td>';
        }).join('');
        return '<tr><th class="person">'+esc(person.full_name)+'</th>'+cells+'</tr>';
      }).join('');
      const heads=dates.map(d=>'<th>'+weekdays[d.getDay()]+'<br>'+d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+'</th>').join('');
      sections.push('<section class="sector"><h2>'+esc(sector)+'</h2><table><thead><tr><th class="person">COLABORADOR</th>'+heads+'</tr></thead><tbody>'+rows+'</tbody></table></section>');
    }
    printWindow.document.open();
    printWindow.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Escala - '+esc(schedule.title)+'</title><style>'+
      '@page{size:A4 landscape;margin:9mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}body{font:10px Arial,sans-serif;color:#26364a;margin:0}header{border-bottom:3px solid #1769aa;padding:0 0 9px;margin-bottom:14px}header h1{font-size:18px;color:#123b70;margin:0 0 4px}header p{margin:0;color:#617187;font-size:10px}.sector{page-break-after:always;break-after:page}.sector:last-child{page-break-after:auto;break-after:auto}h2{font-size:14px;color:#123b70;margin:12px 0 7px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #cfd8e3;padding:4px 2px;text-align:center;vertical-align:middle;overflow-wrap:anywhere}thead th{background:#eaf2fb;color:#174d7e;font-size:8px}th.person{width:135px;text-align:left;padding-left:6px}.person{font-size:9px}.day{font-size:7px}.day small{display:block;font-size:6px;margin-top:2px}.trabalho{background:#d9ead3;color:#274e13}.folga{background:#fff2cc;color:#7f6000}.extra{background:#fce4d6;color:#9c3a00}.plantao{background:#ddebf7;color:#1f4e79}.feriado{background:#e7e6e6;color:#595959}.falta{background:#f4cccc;color:#990000}.atestado,.ferias{background:#e4dfec;color:#604a7b}.pendente{background:#fff2cc;color:#7f6000}.vazio{color:#9aa4b2}.legend{margin-top:8px;color:#526071;font-size:8px}@media print{.sector{page-break-after:always}.sector:last-child{page-break-after:auto}}</style></head><body><header><h1>SEM LIMITE TELECOM · '+esc(schedule.title)+'</h1><p>Período: '+String(schedule.start_date).slice(0,10)+' a '+String(schedule.end_date).slice(0,10)+' · Gerado em '+new Date().toLocaleString('pt-BR')+'</p></header>'+sections.join('')+'<p class="legend"><b>Legenda:</b> Trabalho · Folga · Feriado · Extra · Plantão · Férias · Falta · Atestado · Pendente</p><script>window.onload=()=>setTimeout(()=>window.print(),300);<\/script></body></html>');
    printWindow.document.close();
  }catch(error){if(printWindow&&!printWindow.closed)printWindow.close();alert(error.message||'Não foi possível gerar o PDF.');}
  finally{if(button){button.disabled=false;button.querySelector('b').textContent=oldLabel||'Gerar PDF →';}}
}



async function timekeeping(){
 const root=$('#page'),today=new Date().toISOString().slice(0,10);
 root.innerHTML=`<div class="panel"><div class="section-head"><div><h3>Controle de ponto e jornada</h3><p class="muted">Registro auditável de marcações e acompanhamento diário.</p></div><span class="pill">Módulo inicial</span></div><p class="warning">Nesta primeira etapa, o lançamento é administrativo. Não use como ponto eletrônico oficial antes da validação dos requisitos legais e técnicos.</p><form id="punch-form" class="form-grid"><label>Colaborador<select name="employee_id" required><option value="">Selecione</option>${state.employees.filter(e=>e.active).map(e=>'<option value="'+e.id+'">'+esc(e.full_name)+'</option>').join('')}</select></label><label>Marcação<select name="punch_type"><option value="entrada">Entrada</option><option value="inicio_intervalo">Início do intervalo</option><option value="fim_intervalo">Fim do intervalo</option><option value="saida">Saída</option></select></label><label>Data e hora<input name="punched_at" type="datetime-local"></label><button>Registrar marcação</button></form></div><div class="panel"><div class="section-head"><h3>Marcações registradas</h3><div class="toolbar"><input id="punch-date" type="date" value="${today}"><button id="refresh-punches" type="button">Atualizar</button></div></div><div id="punch-list" class="table-scroll"><p class="muted">Carregando...</p></div></div><div class="panel"><h3>Solicitações de correção</h3><div id="correction-list" class="table-scroll"><p class="muted">Carregando...</p></div></div>`;
 const form=$('#punch-form');
 form.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));if(data.punched_at)data.punched_at=new Date(data.punched_at).toISOString();else delete data.punched_at;try{await api('/timekeeping/punches',{method:'POST',body:JSON.stringify(data)});form.reset();await loadPunches();alert('Marcação registrada e preservada no histórico.');}catch(err){alert(err.message);}};
 $('#refresh-punches').onclick=loadPunches;
 async function loadPunches(){
  const date=$('#punch-date').value||today,rows=await api('/timekeeping/punches?from='+date+'&to='+date);
  $('#punch-list').innerHTML=rows.length?'<table><thead><tr><th>Colaborador</th><th>Tipo</th><th>Data e hora</th><th>Origem</th><th>Registrado por</th><th>Ação</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+esc(p.full_name)+'</td><td>'+esc(({entrada:'Entrada',inicio_intervalo:'Início intervalo',fim_intervalo:'Fim intervalo',saida:'Saída'})[p.punch_type]||p.punch_type)+'</td><td>'+new Date(p.punched_at).toLocaleString('pt-BR')+'</td><td>'+esc(p.source)+'</td><td>'+esc(p.recorded_by_email||'—')+'</td><td><button class="secondary-action correction-request" data-id="'+p.id+'">Solicitar correção</button></td></tr>').join('')+'</tbody></table>':'<div class="empty">Nenhuma marcação nesta data.</div>';
  $('#punch-list').querySelectorAll('.correction-request').forEach(btn=>btn.onclick=async()=>{const reason=prompt('Motivo da correção (mínimo 5 caracteres):');if(!reason)return;const type=prompt('Novo tipo: entrada, inicio_intervalo, fim_intervalo ou saida. Vazio para manter:')||null;const when=prompt('Nova data/hora AAAA-MM-DDTHH:MM. Vazio para manter:')||null;try{await api('/timekeeping/punches/'+btn.dataset.id+'/corrections',{method:'POST',body:JSON.stringify({reason,corrected_type:type,corrected_at:when?new Date(when).toISOString():null})});await loadCorrections();alert('Solicitação enviada para análise.');}catch(err){alert(err.message);}});
 }
 async function loadCorrections(){
  const rows=await api('/timekeeping/corrections');
  $('#correction-list').innerHTML=rows.length?'<table><thead><tr><th>Colaborador</th><th>Original</th><th>Correção solicitada</th><th>Motivo</th><th>Status</th><th>Ação</th></tr></thead><tbody>'+rows.map(c=>'<tr><td>'+esc(c.full_name)+'</td><td>'+new Date(c.original_at).toLocaleString('pt-BR')+'</td><td>'+esc(c.corrected_type||'Manter tipo')+' · '+(c.corrected_at?new Date(c.corrected_at).toLocaleString('pt-BR'):'Manter horário')+'</td><td>'+esc(c.reason)+'</td><td>'+esc(c.status)+'</td><td>'+(c.status==='pendente'?'<button class="review-correction" data-id="'+c.id+'" data-status="aprovada">Aprovar</button> <button class="danger-button review-correction" data-id="'+c.id+'" data-status="recusada">Recusar</button>':'—')+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">Nenhuma solicitação de correção.</div>';
  $('#correction-list').querySelectorAll('.review-correction').forEach(btn=>btn.onclick=async()=>{if(!confirm('Confirmar '+btn.dataset.status+' esta solicitação?'))return;try{await api('/timekeeping/corrections/'+btn.dataset.id+'/review',{method:'PATCH',body:JSON.stringify({status:btn.dataset.status})});await loadCorrections();}catch(err){alert(err.message);}});
 }
 try{await Promise.all([loadPunches(),loadCorrections()]);}catch(err){root.insertAdjacentHTML('beforeend','<div class="warning">'+esc(err.message)+'</div>');}
}

boot();
