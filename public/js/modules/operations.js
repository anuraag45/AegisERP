import {apiCall,store} from '../app.js'

const labels={low:'Low stock',pending:'Open purchases',movements:'Stock movements',sales:'Sales history'}
const actions={reorder:'Draft purchase',receive:'Receive purchase',sale:'Draft sale'}
const errors={
  configure_provider:'Connect a model on the server to ask a question. The reports below are available without AI.',
  provider_failure:'The assistant could not respond. Try again or use a report.',
  missing_sku:'Name a single exact product code for a purchase draft.',
  invalid_plan:'I could not identify a supported report. Try asking about stock shortages.',
  not_due:'Stock is above the alert level or a purchase is already open.',
  invalid_stock:'Check the available stock and requested quantity.',
  invalid_party:'Choose an existing customer or link the product to a vendor in Inventory.',
  stale:'The product or order changed. Review a new draft.',
  expired:'The draft expired. Create a new one.',
  no_open_purchase:'There is no open purchase for this product.',
  forbidden:'Your current role does not permit this action.'
}
function node(tag,text,style) {
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  if(style)el.className=style
  return el
}
function button(text,fn,style='btn btn-outline'){
  const el=node('button',text,style)
  el.type='button'
  el.onclick=fn
  return el
}
function ledger(headers,rows){
  const table=node('table',null,'data-table')
  const heading=table.createTHead().insertRow()
  for(const header of headers)heading.append(node('th',header))
  const body=table.createTBody()
  for(const values of rows){
    const tr=body.insertRow()
    for(const [i,value] of values.entries()){
      const td=tr.insertCell()
      td.dataset.label=headers[i]
      td.append(value??'—')
    }
  }
  return table
}
const date=value=>value?new Date(value).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'—'

export async function render(container){
  container.innerHTML=`
    <section class="ops">
      <div class="page-header">
        <div><h1>Orders &amp; operations</h1><p class="muted">Review shortages, receive purchases and record sales.</p></div>
        <div class="ops-actions"><button class="btn btn-outline" id="report">Evaluation</button><button class="btn btn-primary" id="order">New order</button></div>
      </div>
      <form class="ops-ask"><label for="ops-question">Operations assistant</label>
        <div><input id="ops-question" class="form-control" required maxlength="300" placeholder="What needs restocking?"><button class="btn btn-primary">Ask AI</button></div>
        <p class="muted">Only your question goes to the model. Use synthetic data. Changes require confirmation.</p>
      </form>
      <div class="ops-tabs" role="group" aria-label="Operational reports"></div>
      <div class="ops-msg" role="status"></div>
      <section class="ops-paper"><header><h2></h2><span></span></header>
        <div id="ops-result" class="table-container"></div></section>
      <dialog aria-labelledby="op-title"><div class="ops-dialog"></div></dialog>
    </section>`
  const root=container.querySelector('.ops'),get=q=>root.querySelector(q)
  const dialog=get('dialog'),box=get('.ops-dialog'),msg=get('.ops-msg'),out=get('#ops-result')
  let current='low',rows=[],products=[],customers=[],vendors=[],busy=false
  const canWrite=store.state.role!=='Employee'
  get('#order').hidden=!canWrite
  const vendorName=id=>vendors.find(v=>v.id===id)?.name||id
  const clientName=id=>customers.find(v=>v.id===id)?.name||id
  function open(title){
    const h=node('h2',title)
    h.id='op-title'
    box.replaceChildren(h)
    if(!dialog.open)dialog.showModal()
    const close=button('Close',()=>dialog.close(),'btn btn-ghost')
    close.classList.add('ops-close')
    box.append(close)
  }
  function draft(tool='reorder',sku=''){
    open('New order')
    const form=node('form')
    form.innerHTML=`<label>Action<select name="tool" class="form-control"></select></label>
      <label>Product<select name="sku" class="form-control" required><option value="">Select a product</option></select></label>
      <label>Customer<select name="party" class="form-control"><option value="">Select a customer</option></select></label>
      <label>Units<input class="form-control" type="number" name="units" min="1" step="1"></label>
      <p class="muted"></p><button class="btn btn-primary">Review draft</button>`
    const f=form.elements
    for(const [key,text] of Object.entries(actions)) f.tool.add(new Option(text,key))
    for(const p of products)f.sku.add(new Option(p.sku+' · '+p.name,p.sku))
    for(const c of customers)f.party.add(new Option(c.name,c.id))
    f.sku.value=sku
    f.tool.value=tool
    f.tool.onchange=()=>{
      for(const el of [f.units,f.party]){
        el.parentNode.hidden=f.tool.value!=='sale'
        el.required=!el.parentNode.hidden
      }
      form.querySelector('p').textContent={
        reorder:'Order enough to reach one unit above the alert level. Stock changes only on receipt.',
        sale:'Confirmed sales remove units immediately.',
        receive:'Receive the full open purchase into inventory.'
      }[f.tool.value]
    }
    f.tool.onchange()
    form.onsubmit=e=>{
      e.preventDefault()
      dialog.close()
      run({action:'preview',tool:f.tool.value,sku:f.sku.value,party:f.party.value,units:Number(f.units.value)})
    }
    box.append(form)
    f.tool.focus()
  }
  function confirm(d,tool){
    open(actions[tool]||'Review change')
    const details=node('dl')
    for(const [key,value] of [['Product',d.sku],[tool==='sale'?'Customer':'Vendor',tool==='sale'?clientName(d.party):vendorName(d.party)],['Units',d.units],['Current stock',d.before],['After confirmation',d.after]]){
      details.append(node('dt',key),node('dd',value))
    }
    box.append(details,node('p',tool==='reorder'?'This opens a purchase. Inventory stays unchanged until receipt.':'This changes stock immediately. Check the quantity before confirming.','muted'),
      button('Confirm change',()=>{dialog.close();run({action:'confirm',id:d.id})},'btn btn-primary'))
  }
  function paint(query=''){
    const filtered=rows.filter(r=>Object.values(r).join(' ').toLowerCase().includes(query.toLowerCase()))
    get('.ops-paper h2').textContent=labels[current]
    get('.ops-paper header span').textContent=filtered.length+' '+(filtered.length===1?'record':'records')
    for(const b of root.querySelectorAll('.ops-tabs button'))b.setAttribute('aria-pressed',b.value===current)
    if(!filtered.length){out.replaceChildren(node('p',query?'No matching records.':'No records for this report.','ops-empty'));return}
    const headers={
      low:['Product','On hand','Alert level','Vendor','Suggested units'],
      pending:['Product','Vendor','Units','Ordered'],
      movements:['Product','Movement','Units','Recorded'],
      sales:['Product','Customer','Units','Unit price','Sold']
    }[current]
    const editable=canWrite&&['low','pending'].includes(current)
    if(editable)headers.push('Action')
    const data=filtered.map(r=>{
      const sku=r.sku||products.find(p=>p.id===r.productId)?.sku||r.productId
      const code=node('strong',sku)
      if(current==='low'){
        const qty=node('span',r.quantity,'ops-qty'+(r.quantity===0?' depleted':''))
        const cells=[code,qty,r.min_alert_threshold,vendorName(r.vendor_id),r.min_alert_threshold+1-r.quantity]
        if(editable)cells.push(button('Draft purchase',()=>run({action:'preview',tool:'reorder',sku}),'btn btn-outline btn-sm'))
        return cells
      }
      if(current==='pending'){
        const cells=[code,vendorName(r.party),r.units,date(r.createdAt)]
        if(editable)cells.push(button('Receive',()=>run({action:'preview',tool:'receive',sku}),'btn btn-outline btn-sm'))
        return cells
      }
      if(current==='sales')return [code,clientName(r.party),r.units,r.unitPrice,date(r.completedAt)]
      const sale=r.kind==='sale',negative=sale||r.type==='OUT'
      return [code,sale?'Sale':r.kind?'Purchase receipt':negative?'Stock out':'Stock in',(negative?'−':'+')+(r.units??r.changeQty),date(r.completedAt||r.timestamp)]
    })
    out.replaceChildren(ledger(headers,data))
  }
  async function run(body,notice=''){
    if(busy)return
    busy=true
    msg.textContent=body.action==='ask'?'Interpreting question…':'Checking records…'
    root.setAttribute('aria-busy','true')
    try{
      const data=await apiCall('/api/operations','POST',body)
      msg.textContent=notice
      if(body.action==='confirm'){
        busy=false
        return await run({action:'preview',tool:data.tool==='sale'?'sales':data.tool==='receive'?'movements':'pending'},'Change recorded')
      }
      if(data.tool==='abstain'){msg.textContent='I can check shortages, open purchases, movements or sales, and draft a purchase for one SKU.';return}
      if(data.proposal){confirm(data.proposal,data.tool);return}
      current=data.tool
      rows=data.rows
      document.getElementById('global-search').value=''
      paint()
    }catch(e){msg.textContent=errors[e.message]||e.message.replaceAll('_',' ')}
    finally{busy=false;root.removeAttribute('aria-busy')}
  }
  for(const [tool,text] of Object.entries(labels)){
    const b=button(text,()=>run({action:'preview',tool}),'ops-tab')
    b.value=tool
    get('.ops-tabs').append(b)
  }
  get('#order').onclick=()=>draft()
  get('.ops-ask').onsubmit=e=>{e.preventDefault();run({action:'ask',question:get('#ops-question').value})}
  get('#report').onclick=async()=>{
    open('Evaluation')
    try{
      const report=await (await fetch('/operations-report.json')).json()
      box.append(node('p',report.passed+' automated checks passed. Includes synthetic records and provider doubles.','muted'))
      const pane=node('div',null,'ops-checks')
      pane.append(ledger(['Scenario','Result','Time'],Object.entries(report.tests).map(([name,t])=>[name,t.expected===t.actual?'Pass':'Fail',t.ms+' ms'])))
      box.append(pane)
    }catch{box.append(node('p','Evaluation report unavailable.'))}
  }
  const search=document.getElementById('global-search')
  search.oninput=()=>{if(root.isConnected)paint(search.value)}
  try{
    ;[products,customers,vendors]=await Promise.all(['/api/inventory','/api/crm/customers','/api/crm/vendors'].map(path=>apiCall(path)))
    await run({action:'preview',tool:'low'})
  }catch{msg.textContent='Could not load order data. Reopen this page to retry.'}
}
