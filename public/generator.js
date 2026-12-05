(() => {
 let busy=false,mounting=false;
 const api=async(path,body)=>{const r=await fetch('/api'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Falha ao gerar escala.');return d;};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const parse=s=>new Date(s+'T00:00:00Z');
 const iso=d=>d.toISOString().slice(0,10);
 const br=s=>s?parse(s).toLocaleDateString('pt-BR',{timeZone:'UTC'}):'';
 const monthName=d=>d.toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
 function buildMonths(start,end){
  const out=[];let cursor=parse(start),last=parse(end);
  while(cursor<=last){const monthEnd=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,0));const finish=monthEnd<last?monthEnd:last;out.push({start_date:iso(cursor),end_date:iso(finish),title:'Escala '+monthName(cursor)});cursor=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,1));}
  return out;
 }
 async function mount(){
  if(mounting)return;const root=document.querySelector('#page');if(!root||!root.querySelector('#schedule-select')||root.querySelector('#auto-generator'))return;mounting=true;
  const panel=document.createElement('section');panel.id='auto-generator';panel.className='panel';
  panel.innerHTML='<div class="section-head"><div><h3>Gerador automático 5x2 — calendário completo</h3><p class="muted">13 períodos mensais, com ciclo contínuo entre os meses. A prévia não grava dados.</p></div><span class="pill">Rascunho</span></div>'+
   '<form id="auto-form" class="form-grid"><label>Início do calendário<input name="start_date" type="date" value="2026-12-16" required></label><label>Fim do calendário<input name="end_date" type="date" value="2027-12-31" required></label>'+
   '<button type="submit" id="auto-preview">Gerar prévia dos 13 meses</button></form><div id="auto-result" class="auto-result"></div>';
  root.insertBefore(panel,root.firstElementChild);mounting=false;
  panel.querySelector('#auto-form').addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;busy=true;const form=Object.fromEntries(new FormData(e.target)),out=panel.querySelector('#auto-result');
   if(form.start_date!=='2026-12-16'||form.end_date!=='2027-12-31'){if(!confirm('O calendário solicitado foi 16/12/2026 a 31/12/2027. Deseja usar outro período?')){busy=false;return;}}
   if(form.end_date<form.start_date){alert('A data final deve ser posterior à inicial.');busy=false;return;}
   const months=buildMonths(form.start_date,form.end_date);
   if(months.length>13){alert('Para manter a visualização mensal, gere no máximo 13 períodos por vez.');busy=false;return;}
   out.innerHTML='<p class="muted">Calculando '+months.length+' períodos mensais, sem reiniciar os ciclos na virada do mês…</p>';
   try{
    const previews=[];for(let i=0;i<months.length;i++){const m=months[i];out.innerHTML='<p class="muted">Calculando mês '+(i+1)+' de '+months.length+': '+esc(m.title)+'…</p>';const d=await api('/schedules/generate',{...m,action:'preview',cycle_origin:form.start_date});previews.push({month:m,data:d});}
    render(previews,form,out);
   }catch(err){out.innerHTML='<div class="warning">'+esc(err.message)+'</div>';}finally{busy=false;}
  });
 }
 function render(previews,form,out){
  const sums=previews.reduce((a,x)=>{const s=x.data.summary||{};for(const k of ['days','assignments','financePlantao'])a[k]=(a[k]||0)+(s[k]||0);a.employees=Math.max(a.employees||0,s.employees||0);return a;},{});
  const warnings=previews.flatMap(x=>(x.data.warnings||[]).map(w=>x.month.title+': '+w));
  const pending=previews.flatMap(x=>(x.data.pending||[]).map(p=>({...p,month:x.month.title})));
  const weekly=previews.flatMap(x=>(x.data.weeklyExceptions||[]).map(p=>({...p,month:x.month.title})));
  const monthRows=previews.map(x=>'<tr><td>'+esc(x.month.title)+'</td><td>'+br(x.month.start_date)+' a '+br(x.month.end_date)+'</td><td>'+x.data.summary.assignments+'</td><td>'+(x.data.warnings||[]).length+'</td><td>'+(x.data.pending||[]).length+'</td></tr>').join('');
  let html='<div class="auto-summary"><div><b>'+sums.employees+'</b><small>colaboradores</small></div><div><b>'+sums.days+'</b><small>dias de calendário</small></div><div><b>'+sums.assignments+'</b><small>marcações previstas</small></div><div><b>'+sums.financePlantao+'</b><small>plantões financeiros</small></div></div>'+
   '<div class="warning">Prévia de '+previews.length+' períodos mensais. Os ciclos usam a data-base global '+br(form.start_date)+' e continuam entre os meses. Nada foi gravado.</div>'+
   '<h4>Períodos que serão criados</h4><div class="table-scroll"><table><thead><tr><th>Mês</th><th>Período</th><th>Marcações</th><th>Alertas</th><th>Pendências</th></tr></thead><tbody>'+monthRows+'</tbody></table></div>';
  if(warnings.length)html+='<h4>Alertas do gerador ('+warnings.length+')</h4><ul>'+warnings.slice(0,30).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  if(pending.length)html+='<h4>Dados pendentes ('+pending.length+')</h4><ul>'+pending.slice(0,30).map(x=>'<li><b>'+esc(x.employee)+'</b> — '+esc(x.month)+': '+esc(x.reason)+'</li>').join('')+'</ul>';
  if(weekly.length)html+='<h4>Conferência semanal ('+weekly.length+' ocorrências)</h4><div class="table-scroll"><table><thead><tr><th>Colaborador</th><th>Semana</th><th>Dias</th><th>Horas</th><th>Referência</th></tr></thead><tbody>'+weekly.slice(0,30).map(x=>'<tr><td>'+esc(x.employee)+'</td><td>'+br(x.week_start)+'</td><td>'+x.days+'</td><td>'+x.hours+'h</td><td>'+x.target+'h</td></tr>').join('')+'</tbody></table></div><p class="muted">Exibindo até 30 ocorrências. Confira as semanas parciais e feriados com o RH.</p>';
  html+='<div class="auto-confirm"><label><input id="auto-accept" type="checkbox"> Revisei os alertas e autorizo criar todos os meses como rascunho, mantendo as pendências.</label><button id="auto-create" type="button">Confirmar e criar '+previews.length+' rascunhos</button></div>';
  out.innerHTML=html;
  out.querySelector('#auto-create').addEventListener('click',async()=>{
   if(!out.querySelector('#auto-accept').checked){alert('Marque a confirmação após revisar a prévia.');return;}
   if(!confirm('Criar '+previews.length+' escalas mensais como RASCUNHO? Escalas existentes não serão alteradas.'))return;
   const button=out.querySelector('#auto-create');button.disabled=true;button.textContent='Criando períodos…';const created=[];
   try{
    for(let i=0;i<previews.length;i++){const m=previews[i].month;button.textContent='Criando '+(i+1)+' de '+previews.length+'…';const result=await api('/schedules/generate',{...m,action:'create',confirm:true,accept_warnings:true,cycle_origin:form.start_date});created.push(result.schedule);}
    out.innerHTML='<div class="success-text">Concluído: '+created.length+' escalas mensais criadas como rascunho, de '+br(created[0].start_date)+' até '+br(created[created.length-1].end_date)+'.</div><ul>'+created.map(s=>'<li>'+esc(s.title)+'</li>').join('')+'</ul><button id="auto-reload" type="button">Atualizar lista de escalas</button>';
    out.querySelector('#auto-reload').onclick=()=>location.reload();
   }catch(err){button.disabled=false;button.textContent='Tentar novamente';out.insertAdjacentHTML('beforeend','<div class="warning">A criação foi interrompida: '+esc(err.message)+'. Os meses já criados permanecem como rascunho; confira a lista antes de tentar novamente.</div>');}
  });
 }
 const observer=new MutationObserver(()=>{mount().catch(()=>{});});
 const start=()=>{const root=document.querySelector('#page');if(root){observer.observe(root,{childList:true,subtree:true});mount().catch(()=>{});}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
