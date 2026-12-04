(() => {
 let busy=false,mounting=false;
 const api=async(path,body)=>{const r=await fetch('/api'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Falha ao gerar escala.');return d;};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const plusDay=s=>{const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
 const nextMonthEnd=s=>{const d=new Date(s+'T00:00:00Z'),target=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)),lastDay=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate(),day=Math.min(d.getUTCDate(),lastDay);target.setUTCDate(day-1);return target.toISOString().slice(0,10);};
 const br=s=>s?new Date(s+'T00:00:00Z').toLocaleDateString('pt-BR'):'';
 async function mount(){
  if(mounting)return;const root=document.querySelector('#page');if(!root||!root.querySelector('#schedule-select')||root.querySelector('#auto-generator'))return;mounting=true;
  const schedules=await fetch('/api/schedules',{credentials:'same-origin'}).then(r=>r.json()).catch(()=>[]);
  const latest=[...schedules].sort((a,b)=>String(b.end_date).localeCompare(String(a.end_date)))[0];
  const start=latest?plusDay(String(latest.end_date).slice(0,10)):new Date().toISOString().slice(0,10),end=nextMonthEnd(start);
  const panel=document.createElement('section');panel.id='auto-generator';panel.className='panel';
  panel.innerHTML='<div class="section-head"><div><h3>Gerador automático 5x2</h3><p class="muted">Cria uma prévia para o próximo período. Nada é gravado até a confirmação.</p></div><span class="pill">Rascunho</span></div>'+
   '<form id="auto-form" class="form-grid"><label>Nome da escala<input name="title" value="Escala automática '+br(start)+' a '+br(end)+'" required></label>'+
   '<label>Data inicial<input name="start_date" type="date" value="'+start+'" required></label><label>Data final<input name="end_date" type="date" value="'+end+'" required></label>'+
   '<button type="submit" id="auto-preview">Gerar prévia</button></form><div id="auto-result" class="auto-result"></div>';
  root.insertBefore(panel,root.firstElementChild);mounting=false;
  panel.querySelector('#auto-form').addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;busy=true;const form=Object.fromEntries(new FormData(e.target)),out=panel.querySelector('#auto-result');
   out.innerHTML='<p class="muted">Calculando folgas, jornadas e rodízio do Financeiro…</p>';
   try{const data=await api('/schedules/generate',{...form,action:'preview'});render(data,form,out);}
   catch(err){out.innerHTML='<div class="warning">'+esc(err.message)+'</div>';}finally{busy=false;}
  });
 }
 function render(data,form,out){
  const warnings=data.warnings||[],pending=data.pending||[],exceptions=data.weeklyExceptions||[];
  let html='<div class="auto-summary"><div><b>'+data.summary.employees+'</b><small>colaboradores</small></div><div><b>'+data.summary.days+'</b><small>dias</small></div><div><b>'+data.summary.assignments+'</b><small>marcações</small></div><div><b>'+data.summary.financePlantao+'</b><small>plantões financeiros</small></div></div>'+
   '<div class="warning">Prévia calculada, ainda não salva. A escala será criada como RASCUNHO e precisará de validação do RH.</div>';
  if(warnings.length)html+='<h4>Alertas do gerador ('+warnings.length+')</h4><ul>'+warnings.slice(0,20).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
  if(pending.length)html+='<h4>Horários pendentes ('+pending.length+')</h4><ul>'+pending.map(x=>'<li><b>'+esc(x.employee)+'</b>: '+esc(x.reason)+'</li>').join('')+'</ul>';
  if(exceptions.length)html+='<h4>Conferência semanal ('+exceptions.length+' exceções)</h4><div class="table-scroll"><table><thead><tr><th>Colaborador</th><th>Semana</th><th>Dias</th><th>Horas</th><th>Meta</th></tr></thead><tbody>'+
   exceptions.slice(0,20).map(x=>'<tr><td>'+esc(x.employee)+'</td><td>'+br(x.week_start)+'</td><td>'+x.days+'</td><td>'+x.hours+'h</td><td>'+x.target+'h</td></tr>').join('')+
   '</tbody></table></div><p class="muted">Exibindo até 20 ocorrências. Semanas com feriado ou período parcial também exigem conferência.</p>';
  html+='<div class="auto-confirm"><label><input id="auto-accept" type="checkbox"> Revisei os alertas e autorizo criar a escala em rascunho, mantendo as pendências sinalizadas.</label><button id="auto-create" type="button">Confirmar e criar rascunho</button></div>';
  out.innerHTML=html;
  out.querySelector('#auto-create').addEventListener('click',async()=>{
   if(!out.querySelector('#auto-accept').checked){alert('Marque a confirmação após revisar a prévia.');return;}
   if(!confirm('Criar esta escala como RASCUNHO? Nenhuma escala existente será alterada.'))return;
   const button=out.querySelector('#auto-create');button.disabled=true;button.textContent='Gravando…';
   try{const result=await api('/schedules/generate',{...form,action:'create',confirm:true,accept_warnings:true});
    out.innerHTML='<div class="success-text">Escala criada como rascunho: <b>'+esc(result.schedule.title)+'</b>. '+result.summary.assignments+' marcações gravadas.</div><button id="auto-reload" type="button">Atualizar lista de escalas</button>';
    out.querySelector('#auto-reload').onclick=()=>location.reload();
   }catch(err){button.disabled=false;button.textContent='Confirmar e criar rascunho';alert(err.message);}
  });
 }
 const observer=new MutationObserver(()=>{mount().catch(()=>{});});
 const start=()=>{const root=document.querySelector('#page');if(root){observer.observe(root,{childList:true,subtree:true});mount().catch(()=>{});}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();