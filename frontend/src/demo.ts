import type { BusinessOut, CustomerOut, ProductOut, TransactionOut, TransactionCreatePayload, ProductCreatePayload, PartyUpdatePayload, ForecastResponse, DashboardResponse, TokenResponse } from './types'

export const demoToken = 'local-freshbasket-demo'
const key = 'cashpilot_freshbasket_demo_v1'
const id = () => crypto.randomUUID()
function date(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
}
type Store = {
  sampleRevision?: number
  business: BusinessOut
  customers: CustomerOut[]
  suppliers: CustomerOut[]
  products: ProductOut[]
  transactions: TransactionOut[]
  openingStock: Record<string, number>
  openingCash: number
}
function transaction(s: Store, p: TransactionCreatePayload): TransactionOut {
  const items = (p.items ?? []).map(i => {
    const product = s.products.find(x => x.id === i.product_id)
    if (!product) throw Error('Choose a product.')
    return { id:id(), product_id:product.id, qty:i.qty, unit_price:i.unit_price ?? (p.type === 'purchase' ? product.avg_cost : product.sale_price), unit_cost_snapshot:product.avg_cost }
  })
  const gross = p.type === 'expense' ? Number(p.expense_amount) : items.reduce((sum,i)=>sum + Number(i.qty)*Number(i.unit_price),0)
  const total = Number((gross - Number(p.discount || 0)).toFixed(2))
  const paid = Number(p.paid_amount || 0)
  if (!(total > 0 && paid >= 0 && paid <= total)) throw Error('Check the total, discount and payment amounts.')
  return { id:id(), business_id:demoToken, type:p.type, items, original_transaction_id:null, customer_id:p.customer_id ?? null, supplier_id:p.supplier_id ?? null, date:p.date, due_date:p.due_date ?? null, total:String(total), discount:p.discount || '0', status:'posted', idempotency_key:p.idempotency_key ?? null, notes:p.notes ?? null, created_at:new Date().toISOString(), amount_paid:String(paid), returns_total:'0', balance_due:(total-paid).toFixed(2) }
}
function seed(): Store {
  const common = {business_id:demoToken}
  const parties = (names:string[]) => names.map(name=>({...common,id:id(),name,phone:null}))
  const products = ['Miniket rice','Masoor dal','Mustard oil'].map((name,i)=>({...common,id:id(),name,sku:'FB-00'+(i+1),kind:'goods' as const,unit:i===2?'litre':'kg',track_inventory:true,reorder_level:'10',sale_price:String([75,140,220][i]),avg_cost:String([60,110,175][i]),expiry_date:null}))
  const s:Store = {business:{id:demoToken,owner_id:'demo-owner',name:'FreshBasket Mart',vertical:'grocery',currency:'BDT',min_cash_reserve:'15000',slow_stock_days_threshold:45,created_at:date(-30)},products,customers:parties(['Nila Akter','Rahim Store']),suppliers:parties(['Dhaka Wholesale','Meghna Foods']),transactions:[],openingCash:22000,openingStock:Object.fromEntries(products.map(p=>[p.id,40]))}
  s.transactions = [
    transaction(s,{type:'sale',date:date(-3),due_date:date(-1),customer_id:s.customers[0].id,items:[{product_id:products[0].id,qty:'20'}],paid_amount:'500'}),
    transaction(s,{type:'purchase',date:date(-2),due_date:date(3),supplier_id:s.suppliers[0].id,items:[{product_id:products[1].id,qty:'30'}],paid_amount:'1000'}),
    transaction(s,{type:'expense',date:date(),expense_amount:'350',paid_amount:'350',notes:'Delivery van'})
  ].reverse()
  return s
}
// Add a separate group of sample records once, including in older saved demos.
function expandSample(s: Store) {
  const contact = (name: string) => ({ id: id(), business_id: s.business.id, name, phone: null })
  const customers = ['Karim Traders', 'Nadia Catering', 'Lake Road Cafe', 'Walk-In Retail'].map(contact)
  const suppliers = ['Padma Wholesale', 'Metro Distribution', 'Sylhet Tea Estate'].map(contact)
  s.customers.push(...customers)
  s.suppliers.push(...suppliers)

  const catalog = [
    ['Basmati Rice 5kg', 'bag', 600, 450, 52],
    ['Soybean Oil 2L', 'bottle', 400, 300, 38],
    ['Refined Sugar 1kg', 'pack', 150, 110, 20],
    ['Sylhet Black Tea', 'box', 240, 175, 30],
    ['Whole Wheat Flour', 'bag', 190, 145, 32],
    ['Olive Oil 2L', 'tin', 2500, 2000, 8],
  ] as const
  for (const [index, [name, unit, price, cost, stock]] of catalog.entries()) {
    const product: ProductOut = { id: id(), business_id: s.business.id, name, unit,
      sku: 'FB-G' + (index + 1), kind: 'goods', track_inventory: true,
      reorder_level: '12', sale_price: String(price), avg_cost: String(cost), expiry_date: null }
    s.products.push(product)
    s.openingStock[product.id] = stock
    const supplier = suppliers[index % suppliers.length]
    const customer = customers[index % customers.length]
    s.transactions.push(transaction(s, {
      type: 'purchase', date: date(-28 + index), due_date: date(2 + index * 2),
      supplier_id: supplier.id, items: [{ product_id: product.id, qty: '10' }],
      paid_amount: String(cost * 3), notes: name + ' restock',
    }))
    for (const [daysAgo, quantity] of [[18, 5], [9, 6], [3, index === 2 ? 9 : 2]]) {
      const settled = daysAgo === 18
      s.transactions.push(transaction(s, {
        type: 'sale', date: date(-daysAgo), customer_id: customer.id,
        due_date: settled ? null : date(daysAgo === 9 ? -2 : index + 1),
        items: [{ product_id: product.id, qty: String(quantity) }],
        paid_amount: String(price * (settled ? quantity : 1)), notes: customer.name + ' order',
      }))
    }
  }
  for (const [daysAgo, amount, notes] of [[16, 650, 'Market delivery'], [8, 1250, 'Electricity bill'], [2, 480, 'Packing supplies']] as const) {
    s.transactions.push(transaction(s, { type: 'expense', date: date(-daysAgo), expense_amount: String(amount), paid_amount: String(amount), notes }))
  }
  s.transactions.sort((a, b) => b.date.localeCompare(a.date))
  s.sampleRevision = 2
  return s
}
export function resetDemo() { localStorage.setItem(key, JSON.stringify(expandSample(seed()))) }
function read(): Store {
  const stored = localStorage.getItem(key)
  const s: Store = stored ? JSON.parse(stored) : seed()
  if (!s.sampleRevision) {
    expandSample(s)
    localStorage.setItem(key, JSON.stringify(s))
  }
  return s
}
function write<T>(fn:(s:Store)=>T):T {
  const s=read(), result=fn(s)
  localStorage.setItem(key,JSON.stringify(s))
  return result
}
export async function enterDemo():Promise<TokenResponse> {
  const s=read()
  return {access_token:demoToken,token_type:'bearer',user:{id:s.business.owner_id,email:'judge@example.test',name:'Demo owner',created_at:s.business.created_at}}
}
const posted=(s:Store)=>s.transactions.filter(t=>t.status==='posted')
const cash=(s:Store)=>posted(s).reduce((sum,t)=>sum+(t.type==='sale'?1:-1)*Number(t.amount_paid),s.openingCash)
function inventory(s:Store) {
  const items=s.products.filter(p=>p.track_inventory).map(p=>{
    let qty=s.openingStock[p.id] ?? 0, sold=0
    for(const t of posted(s)) for(const i of t.items.filter(i=>i.product_id===p.id)){
      qty+=(t.type==='purchase'?1:-1)*Number(i.qty)
      if(t.type==='sale' && t.date>=date(-29)) sold+=Number(i.qty)
    }
    return {...p,product_id:p.id,on_hand_qty:String(qty),stock_value:(qty*Number(p.avg_cost)).toFixed(2),low_stock:qty<=Number(p.reorder_level),slow_stock:false,units_sold_window:String(sold),daily_velocity:String(sold/30),days_of_stock:sold?String(qty*30/sold):null,first_received_date:null}
  })
  return {currency:s.business.currency,as_of:date(),velocity_window_days:30,slow_stock_days_threshold:s.business.slow_stock_days_threshold,total_stock_value:String(items.reduce((v,i)=>v+Number(i.stock_value),0)),slow_stock_value_flagged:'0',slow_stock_pct_of_inventory:'0',items}
}
function balances(s:Store,kind:'customer'|'supplier') {
  return s[kind==='customer'?'customers':'suppliers'].map(p=>{
    const dues=posted(s).filter(t=>t[kind==='customer'?'customer_id':'supplier_id']===p.id && Number(t.balance_due)>0)
    const sum=(rows:TransactionOut[])=>String(rows.reduce((n,t)=>n+Number(t.balance_due),0))
    return {...p,kind,balance_due:sum(dues),overdue_amount:sum(dues.filter(t=>t.due_date && t.due_date<date())),earliest_due_date:dues.flatMap(t=>t.due_date?[t.due_date]:[]).sort()[0]??null}
  })
}
function forecast(s:Store,days:7|14|30):ForecastResponse {
  let closing=cash(s)
  const reserve=Number(s.business.min_cash_reserve)
  const daily=Array.from({length:days},(_,i)=>{
    const day=date(i+1), opening=closing
    const due=posted(s).filter(t=>t.due_date===day)
    const dueSum=(sale:boolean)=>due.filter(t=>(t.type==='sale')===sale).reduce((n,t)=>n+Number(t.balance_due),0)
    const inflow=dueSum(true),outflow=dueSum(false)
    closing+=inflow-outflow
    return {date:day,opening_cash:String(opening),expected_inflows:String(inflow),expected_outflows:String(outflow),confirmed_inflows:'0',estimated_inflows:'0',confirmed_outflows:'0',estimated_outflows:'0',closing_cash:String(closing),below_reserve:closing<reserve}
  })
  const low=daily.reduce((a,b)=>Number(a.closing_cash)<=Number(b.closing_cash)?a:b)
  return {currency:s.business.currency,as_of:date(),horizon_days:days,limited_data:true,history_days:0,min_cash_reserve:String(reserve),lowest_cash_amount:low.closing_cash,lowest_cash_date:low.date,estimated_cash_gap_vs_reserve:String(Math.max(0,reserve-Number(low.closing_cash))),estimated_cash_gap_vs_zero:String(Math.max(0,-Number(low.closing_cash))),gap_start_date:daily.find(d=>d.below_reserve)?.date??null,unlockable_slow_stock_value:'0',assumptions_note:'Demo projection uses outstanding payments on their due dates.',causes:[],daily}
}
function dashboard(days:14|30):DashboardResponse {
  const s=read(), fc=forecast(s,days), inv=inventory(s)
  const sum=(kind:'customer'|'supplier',field:'balance_due'|'overdue_amount')=>String(balances(s,kind).reduce((n,p)=>n+Number(p[field]),0))
  const overdue = sum('customer','overdue_amount')
  const owed = Number(sum('customer','balance_due'))
  const overduePct = owed ? String(Math.round(100 * Number(overdue) / owed)) : '0'
  const available = String(cash(s))
  const reserve = s.business.min_cash_reserve
  const reasons: DashboardResponse['business_alert']['reasons'] = []
  if (Number(overdue) > 0) reasons.push({code:'overdue_dues',severity:'watch',evidence:{overdue,percent:overduePct}})
  if (fc.gap_start_date) reasons.push({code:'reserve_breach',severity:'watch',evidence:{cash:fc.lowest_cash_amount,date:fc.lowest_cash_date,reserve}})
  const dimensions: DashboardResponse['readiness_summary']['dimensions'] = [
    { key:'liquidity_buffer', label:'Cash Available Today', status:Number(available)>=Number(reserve)?'green':'amber', summary:'', evidence:{cash_on_hand:available,min_cash_reserve:reserve}, improvement_action:'Review the cash reserve.' },
    { key:'projected_resilience', label:'Future Cash Position', status:fc.gap_start_date?'amber':'green', summary:'', evidence:{lowest_cash_amount:fc.lowest_cash_amount,lowest_cash_date:fc.lowest_cash_date,horizon_days:String(days),estimated_cash_gap_vs_reserve:fc.estimated_cash_gap_vs_reserve,estimated_cash_gap_vs_zero:fc.estimated_cash_gap_vs_zero}, improvement_action:'Review upcoming payments.' },
  ]
  return {currency:s.business.currency,period_days:days,cash_on_hand:String(cash(s)),min_cash_reserve:s.business.min_cash_reserve,customers_owe:sum('customer','balance_due'),overdue_receivables:sum('customer','overdue_amount'),we_owe_suppliers:sum('supplier','balance_due'),total_stock_value:inv.total_stock_value,slow_stock_value_flagged:'0',slow_stock_pct_of_inventory:'0',estimated_cash_gap_vs_reserve:fc.estimated_cash_gap_vs_reserve,estimated_cash_gap_vs_zero:fc.estimated_cash_gap_vs_zero,gap_date:fc.gap_start_date,incomplete_data:true,recommendations:[],business_alert:{status:reasons.length?'watch':'healthy',as_of:date(),limited_data:true,reasons},readiness_summary:{currency:s.business.currency,overall_status:dimensions.some(d=>d.status==='amber')?'amber':'green',disclaimer:'Sample workspace',dimensions}}
}
function contactCrud(key:'customers'|'suppliers'){
  return {
    add:(p:PartyUpdatePayload)=>write(s=>{const row={...p,phone:p.phone??null,id:id(),business_id:demoToken};s[key].push(row);return row}),
    edit:(id:string,p:PartyUpdatePayload)=>write(s=>Object.assign(find(s[key],id),p)),
    remove:(id:string)=>write(s=>{
      if(s.transactions.some(t=>(key==='customers'?t.customer_id:t.supplier_id)===id)) throw Error('This contact is linked to a transaction.')
      s[key]=s[key].filter(p=>p.id!==id);return {deleted:true}
    })
  }
}
function find<T extends {id:string}>(rows:T[],id:string):T {
  const row=rows.find(p=>p.id===id)
  if(!row) throw Error('Record no longer exists.')
  return row
}
const customers=contactCrud('customers'), suppliers=contactCrud('suppliers')
export const demoMethods={
  getBusiness:()=>read().business,
  updateBusiness:(p:Partial<BusinessOut>)=>write(s=>Object.assign(s.business,p)),
  getDashboard:dashboard,getForecast:(days:7|14|30)=>forecast(read(),days),
  listCustomers:()=>read().customers,createCustomer:customers.add,updateCustomer:customers.edit,deleteCustomer:customers.remove,
  listSuppliers:()=>read().suppliers,createSupplier:suppliers.add,updateSupplier:suppliers.edit,deleteSupplier:suppliers.remove,
  getPartiesBalances:()=>{const s=read();return {currency:s.business.currency,as_of:date(),customers:balances(s,'customer'),suppliers:balances(s,'supplier')}},
  getScenarioOptions: () => {
    const s = read()
    const options = posted(s).filter(t => Number(t.balance_due) > 0 && (t.type === 'sale' || t.type === 'purchase')).map(t => {
      const sale = t.type === 'sale'
      const party = sale ? s.customers.find(p => p.id === t.customer_id) : s.suppliers.find(p => p.id === t.supplier_id)
      return { id: t.id, kind: sale ? 'receivable' : 'payable', label: t.notes || t.type, party_name: party?.name || '', amount: t.balance_due, due_on: t.due_date }
    })
    return { currency: s.business.currency, as_of: date(), receivables: options.filter(o => o.kind === 'receivable'), payables: options.filter(o => o.kind === 'payable'), reorders: [] }
  },
  getInventory:()=>inventory(read()),listProducts:()=>read().products,
  createProduct:(p:ProductCreatePayload)=>write(s=>{const row={...p,id:id(),business_id:demoToken,expiry_date:null};s.products.push(row);return row}),
  updateProduct:(id:string,p:ProductCreatePayload)=>write(s=>Object.assign(find(s.products,id),p)),
  deleteProduct:(id:string)=>write(s=>{
    if(s.transactions.some(t=>t.items.some(i=>i.product_id===id))) throw Error('This product is linked to a transaction.')
    s.products=s.products.filter(p=>p.id!==id);delete s.openingStock[id];return {deleted:true}
  }),
  setOpeningStock:(p:{product_id:string;qty:string;unit_cost:string})=>write(s=>{find(s.products,p.product_id).avg_cost=p.unit_cost;s.openingStock[p.product_id]=(s.openingStock[p.product_id]??0)+Number(p.qty)}),
  setOpeningCash:(p:{amount:string})=>write(s=>{s.openingCash=Number(p.amount)}),
  createTransaction:(p:TransactionCreatePayload)=>write(s=>{const row=transaction(s,p);s.transactions.unshift(row);return row}),
  voidTransaction:(id:string)=>write(s=>{const row=find(s.transactions,id);row.status='void';return row}),
  recordPayment:(id:string,p:{amount:string})=>write(s=>{const t=find(s.transactions,id),amount=Number(p.amount);if(t.status==='void'||!(amount>0 && amount<=Number(t.balance_due)))throw Error('Enter an amount within the outstanding balance.');t.amount_paid=(Number(t.amount_paid)+amount).toFixed(2);t.balance_due=(Number(t.balance_due)-amount).toFixed(2)}),
  listTransactions:(p:{type?:string;unpaidOnly?:boolean;dateFrom?:string;dateTo?:string;limit?:number}={})=>read().transactions.filter(t=>(!p.type||t.type===p.type)&&(!p.unpaidOnly||t.status==='posted'&&Number(t.balance_due)>0)&&(!p.dateFrom||t.date>=p.dateFrom)&&(!p.dateTo||t.date<=p.dateTo)).slice(0,p.limit??Infinity),
  askAdvisor:(_question:string, language:string) => { throw new Error(language === 'bn' ? 'এআই উপদেষ্টা ব্যবহার করতে ব্যাকএন্ড সংযোগ প্রয়োজন।' : 'AI Advisor needs a backend connection.') },
  getAdvisorHistory:()=>[],getAlertEmail:()=>({enabled:false}),
  parseVoiceCommand:({message}:{message:string})=>{
    const match=/^(add|create|delete|remove) (?:a )?(customer|supplier) (.+?)[.!?]?$/i.exec(message.trim())
    if(!match)throw Error('Try “Add customer Mina” or “Delete customer Mina”.')
    return {draft:{action:/^(add|create)$/i.test(match[1])?'create':'delete',entity:match[2].toLowerCase(),name:match[3],target_name:match[3],phone:'',transaction_type:'unknown',items:[]},missing_fields:[]}
  }
}
