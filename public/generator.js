(() => {
 let busy=false,mounting=false;
 const api=async(path,body)=>{const r=await fetch('/api'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Falha ao gerar escala.');return d;};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const parse=s=>new Date(s+'T00:00:00Z');
 const iso=d=>d.toISOString().slice(0,10);
 const br=s=>s?parse(s).toLocaleDateString('pt-BR',{timeZone:'UTC'}):'';
 const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const monthName=d=>d.toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
 function buildMonths(start,end){
  const out=[];let cursor=parse(start),last=parse(end);
  while(cursor<=last){const monthEnd=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,0));const finish=monthEnd<last?monthEnd:last;out.push({start_date:iso(cursor),end_date:iso(finish),title:'Escala '+monthName(cursor)});cursor=new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,1));}
  return out;
 }
 function updateCost(panel){
  const form=panel.querySelector('#auto-form');if(!form)return;
  const salary=Math.max(0,Number(form.elements.salary.value)||0),charges=Math.max(0,Number(form.elements.charges.value)||0),extra=Math.max(0,Math.floor(Number(form.elements.extra_employees.value)||0));
  const count=Number(panel.dataset.employeeCount||0),total=count+extra,monthly=total*salary*(1+charges/100);
  const box=panel.querySelector('#auto-cost-preview');
  if(box)box.innerHTML='<div><b>'+count+'</b><small>colaboradores cadastrados</small></div><div><b>'+extra+'</b><small>funcionários hipotéticos</small></div><div><b>'+total+'</b><small>equipe simulada</small></div><div><b>'+money(monthly)+'</b><small>folha mensal estimada</small></div>';
 }
 async function mount(){
  if(mounting)return;const root=document.querySelector('#page');if(!root||!root.querySelector('#schedule-select')||root.querySelector('#auto-generator'))return;mounting=true;
  const panel=document.createElement('section');panel.id='auto-generator';panel.className='panel';
  panel.innerHTML='<div class="section-head"><div><h3>Simulador automático de jornada 5x2</h3><p class="muted">Gera a prévia hora a hora usando os colaboradores, setores, modelos e feriados cadastrados.</p></div><span class="pill">Simulação · DEV</span></div>'+
   '<form id="auto-form" class="auto-form-grid"><label>Início do calendário<input name="start_date" type="date" value="2026-12-16" required></label><label>Fim do calendário<input name="end_date" type="date" value="2027-12-31" required></label><label>Salário médio por pessoa (R$)<input name="salary" type="number" min="0" step="0.01" value="2200"></label><label>Encargos estimados (%)<input name="charges" type="number" min="0" max="200" step="1" value="40"></label><label>Funcionários adicionais para simular<input name="extra_employees" type="number" min="0" max="500" step="1" value="0"></label><div class="auto-hours-note"><b>Jornada-base do gerador: 42 horas semanais</b><small>O cálculo da escala segue os modelos e ciclos já cadastrados. A jornada de 40h será habilitada quando o motor de cálculo suportar essa distribuição sem distorcer os horários.</small></div><button type="submit" id="auto-preview">Calcular escala automaticamente</button></form>'+
   '<div id="auto-cost-preview" class="auto-summary"><div><b>—</b><small>colaboradores cadastrados</small></div><div><b>0</b><small>funcionários hipotéticos</small></div><div><b>—</b><small>equipe simulada</small></div><div><b>—</b><small>folha mensal estimada</small></div></div><p class="muted auto-note">Os funcionários hipotéticos entram apenas na estimativa de custo; não são cadastrados nem incluídos na escala real.</p><div id="auto-result" class="auto-result"></div>';
  root.insertBefore(panel,root.firstElementChild);mounting=false;
  panel.querySelector('#auto-form').addEventListener('input',()=>updateCost(panel));updateCost(panel);
  panel.querySelector('#auto-form').addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;busy=true;const form=Object.fromEntries(new FormData(e.target)),out=panel.querySelector('#auto-result');
   if(form.end_date<form.start_date){alert('A data final deve ser posterior à inicial.');busy=false;return;}
   const months=buildMonths(form.start_date,form.end_date);
   if(months.length>13){alert('Gere no máximo 13 períodos mensais por simulação.');busy=false;return;}
   const button=panel.querySelector('#auto-preview');button.disabled=true;button.textContent='Calculando…';
   out.innerHTML='<p class="muted">Calculando '+months.length+' períodos, sem reiniciar os ciclos na virada do mês…</p>';
   try{
    const previews=[];for(let i=0;i<months.length;i++){const m=months[i];out.innerHTML='<p class="muted">Calculando mês '+(i+1)+' de '+months.length+': '+esc(m.title)+'…</p>';const d=await api('/schedules/generate',{...m,action:'preview',cycle_origin:form.start_date});previews.push({month:m,data:d});}
    const employeeCount=Math.max(0,...previews.map(x=>Number(x.data.summary?.employees||0)));panel.dataset.employeeCount=String(employeeCount);updateCost(panel);
    render(previews,form,out,employeeCount);
   }catch(err){out.innerHTML='<div class="warning">'+esc(err.message)+'</div>';}finally{busy=false;button.disabled=false;button.textContent='Calcular escala automaticamente';}
  });
 }
 function render(previews,form,out,employeeCount){
  const sums=previews.reduce((a,x)=>{const s=x.data.summary||{};for(const k of ['days','assignments','financePlantao'])a[k]=(a[k]||0)+(s[k]||0);a.employees=Math.max(a.employees||0,s.employees||0);return a;},{});
  const extra=Math.max(0,Math.floor(Number(form.extra_employees)||0)),salary=Math.max(0,Number(form.salary)||0),charges=Math.max(0,Number(form.charges)||0),monthly=(employeeCount+extra)*salary*(1+charges/100);
  const warnings=previews.flatMap(x=>(x.data.warnings||[]).map(w=>x.month.title+': '+w));
  const pending=previews.flatMap(x=>(x.data.pending||[]).map(p=>({...p,month:x.month.title})));
  const weekly=previews.flatMap(x=>(x.data.weeklyExceptions||[]).map(p=>({...p,month:x.month.title})));
  const monthRows=previews.map(x=>'<tr><td>'+esc(x.month.title)+'</td><td>'+br(x.month.start_date)+' a '+br(x.month.end_date)+'</td><td>'+x.data.summary.assignments+'</td><td>'+(x.data.warnings||[]).length+'</td><td>'+(x.data.pending||[]).length+'</td></tr>').join('');
  let html='<div class="auto-result-heading"><h3>Resultado da simulação</h3><span class="pill">'+previews.length+' períodos</span></div>'+
   '<div class="auto-summary"><div><b>'+sums.employees+'</b><small>colaboradores ativos</small></div><div><b>'+sums.days+'</b><small>dias analisados</small></div><div><b>'+sums.assignments.toLocaleString('pt-BR')+'</b><small>marcações calculadas</small></div><div><b>'+money(monthly)+'</b><small>folha mensal estimada</small></div></div>'+
   '<div class="warning">Prévia de '+previews.length+' períodos. O ciclo começa em '+br(form.start_date)+' e continua entre os meses. Nada foi gravado. A folha é uma estimativa simples: quantidade de pessoas × salário médio × encargos informados.</div>'+
   '<h4>Períodos calculados</h4><div class="table-scroll"><table><thead><tr><th>Mês</th><th>Período</th><th>Marcações</th><th>Alertas</th><th>Pendências</th></tr></thead><tbody>'+monthRows+'</tbody></table></div>';
  if(extra)html+='<div class="auto-virtual-note"><b>Simulação de contratação:</b> '+extra+' funcionário(s) adicional(is), com custo estimado de '+money(extra*salary*(1+charges/100))+' por mês. Eles não aparecem na escala gerada até serem cadastrados no RH.</div>';
  if(warnings.length)html+='<h4>Alertas do gerador ('+warnings.length+')</h4><ul>'+warnings.slice(0,40).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  if(pending.length)html+='<h4>Dados pendentes ('+pending.length+')</h4><ul>'+pending.slice(0,40).map(x=>'<li><b>'+esc(x.employee)+'</b> — '+esc(x.month)+': '+esc(x.reason)+'</li>').join('')+'</ul>';
  if(weekly.length)html+='<h4>Conferência semanal ('+weekly.length+' ocorrências)</h4><div class="table-scroll"><table><thead><tr><th>Colaborador</th><th>Semana</th><th>Dias</th><th>Horas</th><th>Referência</th></tr></thead><tbody>'+weekly.slice(0,40).map(x=>'<tr><td>'+esc(x.employee)+'</td><td>'+br(x.week_start)+'</td><td>'+x.days+'</td><td>'+x.hours+'h</td><td>'+x.target+'h</td></tr>').join('')+'</tbody></table></div><p class="muted">Exibindo até 40 ocorrências. Confira semanas parciais, feriados e instrumentos coletivos com o RH.</p>';
  html+='<div class="auto-confirm"><label><input id="auto-accept" type="checkbox"> Revisei os alertas e autorizo criar os períodos calculados como rascunho, mantendo as pendências.</label><button id="auto-create" type="button">Confirmar e criar '+previews.length+' rascunhos</button></div>';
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