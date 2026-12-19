import { apiCall } from '../app.js'

export async function render(container) {
  container.innerHTML = `
    <header class="page-header"><div class="page-header-text"><h1>Orders &amp; operations</h1>
    <p class="muted">Check stock, draft supplier orders and record sales. Each change needs your confirmation.</p></div>
    <a class="btn btn-outline" href="/operations-report.json" target="_blank" rel="noopener">Evaluation report</a></header>
    <form id="ops" style="display:grid;gap:1rem">
      <label>Ask the operations assistant
        <input class="form-control" name="question" maxlength="300" placeholder="Which products need restocking?"></label>
      <div style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap">
        <button class="btn btn-primary" value="ask">Ask AI</button>
        <span class="muted">Only the question goes to the configured model. Use synthetic data.</span></div>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn btn-outline" value="low">Low stock</button>
        <button class="btn btn-outline" value="pending">Open purchases</button>
        <button class="btn btn-outline" value="movements">Stock movements</button>
        <button class="btn btn-outline" value="sales">Sales history</button></div>
      <div style="display:flex;gap:.75rem;flex-wrap:wrap;align-items:end">
        <label>Product SKU<input name="sku" class="form-control"></label>
        <button class="btn btn-outline" value="reorder">Draft purchase</button>
        <button class="btn btn-outline" value="receive">Receive purchase</button>
        <label>Customer ID<input name="party" class="form-control"></label>
        <label>Sale units<input type="number" name="units" class="form-control" style="width:7rem"></label>
        <button class="btn btn-outline" value="sale">Draft sale</button></div>
      <p class="muted">Purchases replenish to one unit above the stock alert threshold. Receipt adds the ordered units.</p>
    </form>
    <section aria-live="polite" style="overflow:auto;margin-top:2rem" id="ops-result"></section>`
  const form = container.querySelector('#ops')
  const out = container.querySelector('#ops-result')
  async function run(body) {
    if(form.inert) return
    form.inert = true
    out.textContent = 'Checking records…'
    try {
      const data = await apiCall('/api/operations', 'POST', body)
      const draft = data.proposal
      const rows = draft ? [draft] : data.rows
      out.textContent = ''
      const title = document.createElement('h2')
      title.textContent = draft ? 'Review this change before confirming' :
        body.action === 'confirm' ? 'Change recorded' : ({
          low:'Low stock', pending:'Open purchases', sales:'Sales history', movements:'Stock movements'
        })[data.tool]
      out.append(title)
      if (!rows.length) return out.append('No matching records.')
      const table = document.createElement('table')
      table.style.cssText='width:100%;text-align:left;margin:1rem 0'
      const keys = [...new Set(rows.flatMap(Object.keys))]
      for (const row of [null,...rows]) {
        const tr = table.insertRow()
        for (const key of keys) {
          const cell = document.createElement(row?'td':'th')
          cell.textContent = row ? row[key] ?? '—' : key.replaceAll('_',' ')
          cell.style.cssText='padding:.75rem;border-bottom:1px solid #8884;white-space:nowrap'
          tr.append(cell)
        }
      }
      out.append(table)
      if (draft) {
        const button = document.createElement('button')
        button.className = 'btn btn-primary'
        button.textContent = 'Confirm change'
        button.onclick = () => run({action:'confirm', id:draft.id})
        out.append(button)
      }
    } catch (e) {
      out.textContent = e.message === 'configure_provider' ? 'AI needs server configuration. Use the stock and order controls below the question.' : e.message.replaceAll('_',' ')
    } finally { form.inert = false }
  }
  form.onsubmit = e => {
    e.preventDefault()
    const tool = e.submitter?.value || 'ask'
    const {question,sku,party,units} = Object.fromEntries(new FormData(form))
    run(tool==='ask'?{action:'ask',question}:{action:'preview',tool,sku,party,units:Number(units)})
  }
  await run({action:'preview',tool:'low'})
}
