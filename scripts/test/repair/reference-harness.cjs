'use strict';
// Actual source components, with explicit native/store boundaries. Not an Expo renderer.
const path = require('node:path');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const fill = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };
const nativeStyles = { create: s => s, hairlineWidth: 1, absoluteFill: fill, absoluteFillObject: fill, flatten: s => Object.assign({}, ...(Array.isArray(s) ? s.flat(Infinity).filter(Boolean) : [s])) };
const themes = load(path.join(root, 'src/constants/theme.ts'), { '@/global.css': {}, 'react-native': { Platform: { select: x => x.android } } });
function createHarness(options = {}) {
  class Clock extends Date { constructor(...args){ super(...(args.length?args:['2026-09-06T12:00:00Z'])); } static now(){return Date.parse('2026-09-06T12:00:00Z');} }
  const events=[]; const lang=options.language??'en'; const theme=themes.Colors[options.theme??'light'];
  let hookIndex=0;
  const react = { memo: f=>f, isValidElement: n=>!!n?.props, Fragment:'Fragment', useMemo:f=>f(),  useCallback:f=>f, useDeferredValue:v=>v, startTransition:work=>work(),
    useRef:v=>({current:v}), useEffect(){}, useImperativeHandle(){}, useId:()=>`id-${hookIndex++}`, forwardRef:f=>p=>f(p,p?.ref??null),
    useState: initial => { const i=hookIndex++; return [Object.hasOwn(options.states??{},i) ? options.states[i] : typeof initial==='function'?initial():initial,
      value=>events.push(['state',i,value])]; },
  };
  const jsx = (type, props={}, key) => typeof type==='function' ? type(props) : ({type,props,key});
  const runtime={jsx,jsxs:jsx,Fragment:'Fragment'};
  const amount=(fils, opts={})=>(fils/100).toLocaleString(lang==='ar'?'ar-AE':'en-AE', {minimumFractionDigits:opts.decimals===false?0:2,maximumFractionDigits:opts.decimals===false?0:2});
  const { moneyCodeRun } = load(path.join(root, 'src/lib/money-code-run.ts'));
  const formatAED=(fils,opts)=>moneyCodeRun(amount(fils,opts),lang==='ar'?'د.إ':'AED',lang);
  const i18n=load(path.join(root,'src/lib/i18n.ts'));i18n.setLanguage(lang);
  const assistantCopy=load(path.join(root,'src/lib/assistant-copy.ts'));
  const parseAmountWithMoneySpec=(value,spec)=>{
    const text=String(value??'').trim().replace(/,/g,'');
    if(!/^\d+(?:\.\d+)?$/.test(text))return null;
    const [whole,fraction='']=text.split('.');
    const exponent=spec?.exponent??2;
    if(fraction.length>exponent)return null;
    const scale=10**exponent;
    const parsed=Number(whole)*scale+Number((fraction+'0'.repeat(exponent)).slice(0,exponent)||0);
    return Number.isSafeInteger(parsed)&&parsed>0?parsed:null;
  };
  const format={ formatAED, formatAmount:amount, formatCompactAED:f=>amount(f,{decimals:false}),
    // AED-ledger forms of the currency-aware helpers: 100 fils per dirham.
    formatAmountForInput:(fils,opts={})=>(fils/100).toFixed(opts.decimals||fils%100?2:0),
    ledgerTypicalMinor:major=>major*100, ledgerWholeMajor:fils=>Math.round(fils/100),
    ledgerNiceMinor:fils=>Math.max(10_000,Math.round(fils/10_000)*10_000),
    ledgerCurrencyLabel:()=>lang==='ar'?'د.إ':'AED',
    getMonthStartDay:()=>1,
    monthStartISO: (key) => `${key}-01`, monthEndISO:key=>{const [y,m]=key.split('-').map(Number);return `${key}-${String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0')}`;},
    monthKey:d=>String(d instanceof Date?d.toISOString():d).slice(0,7),
    monthLabel:(k,short=false)=>new Date(k+'-01T12:00:00Z').toLocaleDateString(lang==='ar'?'ar-AE':'en-GB',{month:short?'short':'long',year:'numeric'}),
    shiftMonthKey:(k,n)=>{const d=new Date(k+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)},
    shortDate:d=>new Date(d+'T12:00:00Z').toLocaleDateString(lang==='ar'?'ar-AE':'en-GB',{month:'short',day:'numeric'}),
    shortDateWithYear:d=>new Date(d+'T12:00:00Z').toLocaleDateString(lang==='ar'?'ar-AE':'en-GB',{month:'short',day:'numeric',...(d.slice(0,4)===String(new Date().getFullYear())?{}:{year:'numeric'})}),
    weekdayShort:d=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d], weekdayName:d=>['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d],
    toISODate:d=>d.toISOString().slice(0,10),clockTime:()=>'',parseAmountToFils:s=>isFinite(Number(s))?Math.round(Number(s)*100):null,parseAmountWithMoneySpec,
    totalAsShown:a=>a.reduce((s,v)=>s+v,0),fullDateTime:tx=>tx.date,friendlyDate:d=>format.shortDate(d),
    daysBetweenISO:(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000),
    shiftISO:(iso,days)=>new Date(Date.parse(iso+'T12:00:00Z')+days*86400000).toISOString().slice(0,10),
  };
  const platform=options.platform??'android';
  const native={View:'View',ActivityIndicator:'ActivityIndicator',Text:'Text',TextInput:'TextInput',Pressable:'Pressable',ScrollView:p=>jsx('ScrollView',p),RefreshControl:'RefreshControl',StyleSheet:nativeStyles,
    Platform:{OS:platform,select:x=>x[platform]??x.default},AppState:{addEventListener:()=>({remove(){}})},InteractionManager:{runAfterInteractions:task=>{task();return{cancel(){}};}},Alert:{alert:m=>events.push(['alert',m])},useWindowDimensions:()=>({width:options.width??390,height:options.height??844,fontScale:options.largeText?1.3:1}),
    // Core Animated as the final frame: values hold what they are given, and runs never start.
    Animated:(()=>{const run={start(){},stop(){}};class Value{constructor(v){this.value=v;}setValue(v){this.value=v;}interpolate(){return this;}}
      return {View:'View',Value,add:(a)=>a,multiply:(a)=>a,timing:()=>run,spring:()=>run,delay:()=>run,sequence:()=>run,parallel:()=>run};})(),
    Easing:{bezier:()=>null}};
  const period=options.period??{mode:'month',key:'2026-09'};
  const periodModule={inPeriod:(date,p)=>typeof p==='string'?date.slice(0,7)===p:p.mode==='month'?date.slice(0,7)===p.key:true,
    periodScanWindow:load(path.join(root,'src/lib/period.ts'),{'@/lib/format':format,'@/lib/i18n':i18n}).periodScanWindow,
    periodRange:()=>'',periodLabel:p=>p.mode==='month'?format.monthLabel(p.key,true):p.mode==='year'?String(p.year):p.mode==='range'?`${format.shortDate(p.from)} – ${format.shortDate(p.to)}`:'All time',toPeriod:p=>typeof p==='string'?{mode:'month',key:p}:p,
    comparablePreviousPeriod:p=>p.mode==='month'?{mode:'month',key:format.shiftMonthKey(p.key,-1)}:null,
    previousPeriod:p=>p.mode==='month'?{mode:'month',key:format.shiftMonthKey(p.key,-1)}:null,isCurrentMonth:p=>typeof p==='object'&&p.mode==='month'&&p.key==='2026-09'};
  const accounts=[
    {id:'enbd',name:'Emirates NBD',kind:'bank',bankName:'Emirates NBD',last4:'4821',openingFils:0,snapshotKind:'balance',snapshotFils:2500000,snapshotTs:1788681600000,color:'#166CA2'},
    {id:'adcb',name:'ADCB',kind:'bank',bankName:'ADCB',last4:'8310',openingFils:0,snapshotKind:'balance',snapshotFils:1700000,snapshotTs:1788681600000,color:'#BD364C'},
    {id:'credit',name:'NBD credit card',kind:'card',bankName:'Emirates NBD',cardType:'credit',last4:'0294',openingFils:0,snapshotKind:'outstanding',snapshotFils:280000,color:'#166CA2'},
    {id:'cash',name:'Cash wallet',kind:'cash',openingFils:50000,color:'#997349'},
  ];
  const transactions=[
    ['rent','Rent',180000,'rent'],['dining','Talabat',62000,'dining'],['transport','ENOC',48000,'transport'],['shopping','Amazon',42000,'shopping'],
    ['utilities','DEWA',31000,'utilities'],['entertainment','Cinema',24000,'entertainment'],['other','Other spending',149000,'other'],
  ].map(([id,title,amountFils,category],i)=>({id,title,amountFils,category,date:`2026-09-0${Math.min(6,2+i)}`,type:'expense',accountId:'enbd',source:'sms'}));
  transactions.push({id:'salary',title:'Salary',amountFils:830000,category:'salary',date:'2026-09-01',type:'income',accountId:'enbd',source:'sms'});
  for(let n=4;n<=8;n++)transactions.push({id:'old-'+n,title:'Past spending',amountFils:400000+n*12000,category:'dining',date:`2026-0${n}-05`,type:'expense',accountId:'enbd',source:'sms'});
  const budgets=[['rent',250000],['dining',150000],['transport',50000],['shopping',100000],['utilities',50000],['entertainment',50000]].map(([category,limitFils])=>({category,limitFils}));
  const bills=[{id:'dewa',title:'DEWA',category:'utilities',amountFils:32000,dueDay:8,paidMonths:[],accountId:'enbd'},
    {id:'telecom',title:'Etisalat',category:'telecom',amountFils:20000,dueDay:7,paidMonths:[],accountId:'enbd'}];
  const cardDues=[{id:'statement',accountId:'credit',dueDate:'2026-09-10',totalDueFils:280000,minDueFils:14000,paidFils:0}];
  const subs=[{title:'Netflix',category:'entertainment',lastAmountFils:4000,avgAmountFils:4000,monthlyEquivalentFils:4000,cadence:'monthly',status:'active',group:'subscription',nextExpectedISO:'2026-09-12',lastChargedISO:'2026-08-12',accountId:'credit'},
    {title:'Spotify',category:'entertainment',lastAmountFils:2200,avgAmountFils:2200,monthlyEquivalentFils:2200,cadence:'monthly',status:'active',group:'subscription',nextExpectedISO:'2026-09-18',lastChargedISO:'2026-08-18',accountId:'credit'}];
  const state={hydrated:true,onboarded:true,language:lang,accounts,transactions,budgets,bills,cardDues,goals:[],captureOptOut:false,historyImport:null,
    privateMode:true,notSubscriptions:[],merchantOverrides:{},billAliases:{},marketId:'AE',ledgerMoney:{currency:'AED',exponent:2},reviewTray:{pending:[]},...options.state};
  if(options.empty){state.transactions=[];state.accounts=[];state.budgets=[];state.bills=[];state.cardDues=[];}
  const store={state,getStateSnapshot:()=>state,getStateGeneration:()=>0};
  for(const name of ['editTransaction','deleteTransaction','setMerchantOverride','setBillAlias','addAccount','editAccount','deleteAccount','addGoal','editGoal','deleteGoal','mergeRenewedCard','markCardsDistinct','addBill','editBill','deleteBill','markBillPaid','setNotSubscription','setSubscriptionCancelled','setAccountBalance','payCardDue','upsertBudget','deleteBudget','applyFxUpdates','setCaptureOptOut','beginHistoryImport','setLedgerMoney'])store[name]=(...args)=>{events.push([name,...args]);return Promise.resolve()};
  const harnessToday=options.now??new Date('2026-09-15T09:00:00Z');
  const deps={react,'react/jsx-runtime':runtime,'@/lib/assistant-copy':assistantCopy,'react-native':native,'@/constants/theme':themes,'@/global.css':{},
    'expo-router':{useRouter:()=>({push:p=>events.push(['route',p]),back:()=>events.push(['back']),
      setParams:p=>{options.params=Object.fromEntries(Object.entries({...options.params,...p}).filter(([,v])=>v!==undefined));events.push(['params',p]);}}),useLocalSearchParams:()=>options.params??{},Redirect:p=>jsx('Redirect',p)},
    'expo-linear-gradient':{LinearGradient:p=>jsx('Gradient',p)},
    '@/hooks/use-hold-in-place':{useHoldInPlace:()=>({anchor:{current:null},hold(){}})},
    '@/hooks/use-theme':{useTheme:()=>theme},'@/hooks/use-language':{useLanguage:()=>lang},'@/hooks/use-large-text-layout':{useLargeTextLayout:()=>!!options.largeText},
    '@/hooks/use-ledger-money':{useLedgerMoney:()=>null},
    // Bills/Wallet/Cards read "today" through this hook rather than freezing a
    // Date at mount. ONE object for the harness's lifetime, because that is
    // the contract the real hook keeps: it holds the Date in `useState` and
    // only replaces it when the app is foregrounded. Handing back a fresh
    // Date per call would invalidate every memo keyed on `now` on every
    // render — which is what the render-cost tests exist to catch.
    '@/hooks/use-today':{useToday:()=>harnessToday,useResumeClock:()=>harnessToday},
    '@/hooks/use-screen-entering':{useScreenEntering:()=>()=>undefined},'@/hooks/use-color-scheme':{useColorScheme:()=>options.theme??'light'},
    '@/hooks/use-reduced-motion':{useReducedMotion:()=>true,useMotionPreference:()=>({ready:true,reducedMotion:true})},'@/lib/haptics':{tapped(){},committed(){}},'@react-navigation/native':{useIsFocused:()=>true,useNavigation:()=>({isFocused:()=>true}),useFocusEffect:()=>{},useScrollToTop:()=>{}},
    '@/lib/foreground-history-priority':{prioritizeForegroundNavigation(){}},
    '@/hooks/use-focus-on-arrival':{useFocusOnArrival:(field,wanted)=>{if(wanted)events.push(['focus-on-arrival',field]);}},
    '@/lib/i18n':i18n,
    '@/lib/format':format,'@/lib/markets':{ledgerCurrencyCode:()=> 'AED',ledgerCurrencyDisplay:()=>lang==='ar'?'د.إ':'AED'},
    '@/lib/period':periodModule,'@/lib/period-context':{usePeriod:()=>({period,setPeriod:p=>events.push(['period',p])})},
    '@/lib/store':{useStore:()=>store},
    '@/lib/onboarding':{normalizePreferredName:value=>typeof value==='string'&&value.trim()?value.trim():null},
    '@/components/ui/screen-scaffold':{ScreenScaffold:p=>jsx('Scaffold',p),useScreenContentInsets:()=>({contentInset:{top:0},contentContainerStyle:{}})},
    '@/components/ledger-currency-sheet':{LedgerCurrencySheet:p=>jsx('Boundary',{...p,name:'LedgerCurrencySheet'}),suggestedLedgerCurrency:()=> 'AED'},
    '@/components/ui/bottom-sheet':{BottomSheet:p=>p.visible?jsx('Sheet',p):null},
    '@/components/ui/spring-pressable':{SpringPressable:p=>jsx('Pressable',p.animatedFeedback ? {...p,style:({pressed})=>[p.style,pressed && !p.disabled && {opacity:p.opacityTo??0.88}]} : p)},
    '@/components/ui/platform-symbol':{PlatformSymbol:p=>p.fallback},
    '@/hooks/use-auto-import':{usePullToRefresh:()=>({refreshing:false,onRefresh:()=>events.push(['refresh'])}),useAutoImport:()=>({captureState:'waiting-for-alert',needsPermission:false,runAutoImport:async()=>events.push(['refresh'])})},
    '@/lib/auto-import':{isSmsScanningAvailable:()=>false,openSmsPermissionSettings:async()=>{}},
    // The money hook captures the original-currency formatter when it first loads.
    '@/lib/fx':{buildReferenceFxUpdates:async()=>[],formatOriginalCurrency:require('../build/fx.js').formatOriginalCurrency},
    '@/lib/fx-summary':{summarizeForeignActivity:()=>({groups:[],transactions:[],totalLocalFils:0})},
    '@/lib/cash-flow':{summarizeCashOutflow:()=>({totalFils:536000,cardPaymentsFils:0,accountOutflowFils:536000})},
    '@/components/lock-gate':{usePrivacyGateCleared:()=>true},'@/lib/purchases':{isProActive:()=>true,proUsableOnThisDevice:()=>true},
    '@/lib/notifications':{syncPaymentReminders:async()=>{}},'@/lib/reminders':{reminderScheduleInputsChanged:(before,after)=>before!==after},'@/lib/launch-performance':{markLaunchPhase(){}},
    '@/components/ui/toast':{useToast:()=>({show:m=>events.push(['toast',m])})},
    '@/components/ui/states':{EmptyMonth:p=>jsx('EmptyMonth',p),SkeletonRows:p=>jsx('SkeletonRows',p)},
    '@/components/recap/story-ticket': { StoryTicket: (props) => jsx('StoryTicket', props) },
    '@/components/recap/recap-logo-trigger':{RecapLogoTrigger:p=>jsx('RecapLogoTrigger',p)},
  };
  const animated={View:'View'};const fade={delay(){return this},duration(){return this},springify(){return this},damping(){return this},stiffness(){return this},reduceMotion(){return this}};
  deps['react-native-reanimated']={__esModule:true,default:animated,FadeIn:fade,FadeInDown:fade,FadeInUp:fade,ReduceMotion:{System:'system'},
    useAnimatedStyle:f=>f(),useSharedValue:v=>({value:v}),runOnJS:f=>f,withSpring:v=>v,withTiming:v=>v,withDelay:(_d,v)=>v,Easing:{bezier:()=>null},interpolate:(v,a,b)=>b[0]+(v-a[0])/(a[1]-a[0])*(b[1]-b[0])};
  deps['react-native-svg']={__esModule:true,default:'svg',Circle:'circle',Line:'line',Path:'path',Rect:'rect',Defs:'defs',LinearGradient:'linearGradient',Stop:'stop'};
  const local=(name,filename)=>deps[name]=load(path.join(root,filename??name.replace('@/', 'src/')+'.tsx'),deps,{Date:Clock});
  deps['@/hooks/use-today'].useReportingClock = load(path.join(root, 'src/hooks/use-today.ts'), deps,
    { Date: Clock, setTimeout: () => 0, clearTimeout() {} }).useReportingClock;
  // Ask Wafra redesign: its copy runs from source; the answer extras are a
  // presentational boundary with their own tests.
  deps['@/lib/biometric-kind']=load(path.join(root,'src/lib/biometric-kind.ts'));
  deps['@/lib/settings-copy']=load(path.join(root,'src/lib/settings-copy.ts'),deps);
  deps['@/lib/assistant-screen-copy']=load(path.join(root,'src/lib/assistant-screen-copy.ts'),deps);
  deps['@/components/assistant-answer-extras']={AssistantPaymentRows:p=>jsx('PaymentRows',p),AssistantMonthChart:p=>jsx('MonthChart',p)};
  deps['@react-native-async-storage/async-storage']={getItem:async()=>null,setItem:async()=>{}};
  local('@/lib/home-widget-preferences','src/lib/home-widget-preferences.ts');
  local('@/lib/home-today','src/lib/home-today.ts');
  local('@/lib/period-pace','src/lib/period-pace.ts');
  local('@/lib/transaction-source','src/lib/transaction-source.ts');
  local('@/lib/transactions-copy','src/lib/transactions-copy.ts');
  // Swipe gestures are native; the row inside is the real component.
  const gesture=new Proxy({},{get:()=>()=>gesture});
  deps['react-native-gesture-handler']={GestureHandlerRootView:p=>jsx('View',p),Gesture:{Pan:()=>gesture},GestureDetector:p=>p.children};
  deps['@/components/swipe-row']={SwipeArea:p=>p.children,SwipeRow:p=>jsx('SwipeRow',{...p,children:p.children})};
  local('@/lib/capture-pause','src/lib/capture-pause.ts');
  deps['@/components/home-add-button']={HomeAddButton:p=>jsx('HomeAddButton',p)};
  deps['@/lib/capture-pause-state']={loadCapturePauseSnooze:async()=>options.snoozedAtMs??null,saveCapturePauseSnooze:async at=>{events.push(['snooze',at]);},
    trackCaptureReadySince:async()=>null,loadCaptureNotPaidYet:async()=>null,saveCaptureNotPaidYet:async at=>{events.push(['not-paid-yet',at]);}};
  // The rule itself: last-backup.test.cjs.
  deps['@/lib/backup-reminder']={backupReminder:()=>options.backupDue??null};
  // Its own rules and memory: capture-never-started.test.cjs. Home's tests say what it answers.
  deps['@/hooks/use-capture-never-started']={useCaptureNeverStarted:()=>({shown:false,route:null,notPaidYet:()=>{events.push(['not-paid-yet']);},...options.neverStarted})};
  local('@/lib/widget-snapshot','src/lib/widget-snapshot.ts');
  deps['@/lib/widget-sync']={requestWidgetSnapshotSync:()=>({cancel(){},done:Promise.resolve('written')}),invalidateWidgetSnapshotSync:async()=> 'cleared'};
  deps['../../modules/wafra-widgets']={setWidgetSnapshot(){},clearWidgetSnapshot(){}};
  // Widget inputs Home shares with the Widgets screen run from source over
  // this harness's ledger (loaded on first use); the hint is a boundary.
  Object.defineProperty(deps,'@/lib/widget-ledger',{enumerable:true,configurable:true,get(){
    const real=load(path.join(root,'src/lib/widget-ledger.ts'),deps);
    Object.defineProperty(deps,'@/lib/widget-ledger',{value:real,enumerable:true,configurable:true,writable:true});
    return real;
  }});
  deps['@/components/widgets/widgets-hint']={WidgetsHint:p=>jsx('WidgetsHint',p)};
  // The final size, as Reduce Motion shows it.
  deps['@/components/ui/grow-bar']={GrowBar:p=>jsx('View',{style:[p.style,p.axis==='width'?{width:`${p.size}%`}:{height:p.size}]})};
  local('@/lib/account-freshness','src/lib/account-freshness.ts');
  local('@/lib/home-widgets','src/lib/home-widgets.ts');
  // Covered by home-goal-order-repair.test.cjs; Home's own tests need no storage repair.
  deps['@/lib/home-goal-order-repair']={repairGoalOrderedHomeOnce:async()=>{}};
  local('@/lib/reference-copy','src/lib/reference-copy.ts');
  local('@/lib/currency-metadata','src/lib/currency-metadata.ts');
  local('@/lib/ledger-money','src/lib/ledger-money.ts');
  const realMarkets = load(path.join(root, 'src/lib/markets.ts'));
  Object.assign(deps['@/lib/markets'], {bankIdentityForName: realMarkets.bankIdentityForName, bankBrandForName: realMarkets.bankBrandForName});
  deps['@noble/hashes/sha2.js'] = require('@noble/hashes/sha2.js');
  deps['@noble/hashes/utils.js'] = require('@noble/hashes/utils.js');
  local('@/lib/transfer-reconciliation','src/lib/transfer-reconciliation.ts');
  local('@/lib/transfer-activity','src/lib/transfer-activity.ts');
  local('@/lib/transfer-separation','src/lib/transfer-separation.ts');
  local('@/lib/transfer-people','src/lib/transfer-people.ts');
  local('@/lib/transfer-activity-copy','src/lib/transfer-activity-copy.ts');
  local('@/lib/transfer-review-copy','src/lib/transfer-review-copy.ts');
  local('@/lib/ui-money-text','src/lib/ui-money-text.ts');
  local('@/lib/ledger','src/lib/ledger.ts');local('@/lib/splits','src/lib/splits.ts');local('@/lib/balances','src/lib/balances.ts');local('@/lib/categories','src/lib/categories.ts');
  // Accounts/Bills redesign: pure figures and their copy, real source.
  local('@/lib/money-places-copy','src/lib/money-places-copy.ts');local('@/lib/money-places','src/lib/money-places.ts');
  local('@/lib/bill-alias','src/lib/bill-alias.ts');
  local('@/lib/merchant-spending','src/lib/merchant-spending.ts');
  local('@/lib/merchant-spending-copy','src/lib/merchant-spending-copy.ts');
  local('@/lib/details-copy','src/lib/details-copy.ts');
  deps['@/components/merchant-month-bars']={MerchantMonthBars:p=>jsx('MerchantMonthBars',p)};
  deps['@/components/merchant-category-rule']={MerchantCategoryRule:p=>jsx('MerchantCategoryRule',p)};
  const recurringSource = load(path.join(root, 'src/lib/subscriptions.ts'), deps);
  deps['@/lib/subscriptions']={...recurringSource, detectSubscriptions:()=>options.empty?[]:subs,activeSubscriptions:s=>s,stoppedSubscriptions:()=>[],trueSubscriptions:s=>s,
    fixedCommitments:()=>[],billCommitments:()=>[],otherCommitments:()=>[],daysUntilNext:s=>Math.round((Date.parse(s.nextExpectedISO)-Date.parse('2026-09-06'))/86400000),
    peekSubscriptionDetection:()=>null,subscriptionDetectionRunning:()=>false};
  local('@/lib/transaction-filter','src/lib/transaction-filter.ts');
  local('@/lib/spending-daily','src/lib/spending-daily.ts');
  local('@/lib/insights','src/lib/insights.ts');local('@/lib/analytics','src/lib/analytics.ts');local('@/lib/reference-presentation','src/lib/reference-presentation.ts');local('@/lib/upcoming-window','src/lib/upcoming-window.ts');
  local('@/lib/spending-outlook','src/lib/spending-outlook.ts');
  const summary=deps['@/lib/insights'].summarizeMonth(state.transactions,period,new Set(state.accounts.map(a=>a.id)),new Set());
  deps['@/lib/cards']={openDues:()=>state.cardDues.map(due=>({due,daysLeft:4,remainingFils:due.totalDueFils,status:'upcoming',minimumKnown:true})),recentlySettledDues:()=>[],
    reissueSuggestions:()=>[],isInactiveAccount:(_s,a)=>!!a.archived,cardFigure:(_s,a)=>({kind:a.cardType==='credit'?'owed':a.snapshotFils===undefined&&a.kind!=='cash'?'unknown':'balance',fils:a.snapshotFils??(a.kind==='cash'?a.openingFils:null)})};
  deps['@/lib/bills']={billsForMonth:()=>state.bills.map(bill=>({bill,status:'upcoming',daysLeft:bill.dueDay-6,dueISO:`2026-09-${String(bill.dueDay).padStart(2,'0')}`}))};
  local('@/lib/upcoming-bills','src/lib/upcoming-bills.ts');
  deps['@/lib/leaving-soon']={daysPhrase:n=>lang==='ar'?`خلال ${n} أيام`:`In ${n} days`};
  deps['@/lib/dashboard-projection']={projectDashboard:()=>({hero:{...summary,netFils:summary.incomeFils-summary.expenseFils},live:true,
    activityRows:state.transactions.filter(tx=>tx.date.slice(0,7)==='2026-09').slice(0,4),accountById:new Map(state.accounts.map(a=>[a.id,a])),internalTransactionIds:new Set(),
    activityDayTotals:state.transactions.filter(tx=>tx.date.slice(0,7)==='2026-09').reduce((m,tx)=>m.set(tx.date,(m.get(tx.date)??0)+(tx.type==='income'?tx.amountFils:-tx.amountFils)),new Map()),
    unreadFormats:{count:0,shouldPrompt:false},uncategorised:{shouldPrompt:false,summary:{merchants:[],paymentPurposes:[],rowCount:0,totalFils:0}},
    upcoming:{items:state.bills.map(b=>({id:b.id,title:b.title,kind:'bill',amountFils:b.amountFils,daysLeft:b.dueDay-6,dateISO:`2026-09-0${b.dueDay}`,billId:b.id}))}})};
  local('@/components/themed-text');local('@/components/ui/icon');local('@/components/ui/money');local('@/components/ui/category-avatar');
  // Home's Today figure rolls its digits (rolling-money.test.cjs); here it renders as the Money it formats like.
  deps['@/components/ui/rolling-money']={RollingMoney:p=>deps['@/components/ui/money'].Money(p)};
  local('@/components/merchant-spending-link');
  deps['@/components/ui/bank-avatar']={BankAvatar:p=>jsx('BankAvatar',p)};
  deps['@/components/ui/merchant-avatar']={MerchantAvatar:p=>deps['@/components/ui/category-avatar'].CategoryAvatar(p)};
  deps['@/components/ui/tile']={AccountTile:({account,size=32})=>jsx('AccountIcon',{account,size}),CategoryTile:p=>deps['@/components/ui/category-avatar'].CategoryAvatar(p)};
  deps['@/components/ui/action-icon-button']={ActionIconButton:p=>jsx('Pressable',{...p,children:deps['@/components/ui/icon'].Icon({name:p.icon,size:20,color:theme.text})})};
  local('@/components/ui/segmented-control');local('@/components/ui/progress-bar');local('@/components/ui/text-field');
  deps['@/components/ui/charts']={useRamp:()=>['#1F6B52','#488269','#779E89','#A7BFAC','#C8D8C9'],ProgressBar:deps['@/components/ui/progress-bar'].ProgressBar};
  deps['@/components/ui/period-pill']={SectionHeader:p=>jsx('SectionHeader',p)};
  for(const [module,name] of [['period-sheet','PeriodSheet'],['entry-detail-sheet','EntryDetailSheet'],['card-payment-sheet','CardPaymentSheet'],['bill-detail-sheet','BillDetailSheet'],
    ['card-detail-sheet','CardDetailSheet'],['transaction-filter-sheet','TransactionFilterSheet'],['ui/amount-sheet','AmountSheet'],['ui/choice-sheet','ChoiceSheet'],['ui/confirm-sheet','ConfirmSheet'],['ui/category-chips','CategoryChips'],['limit-sheet','LimitSheet']]) {
    deps['@/components/'+module]={[name]:p=>jsx('Boundary',{...p,name})};
  }
  // Manual Add: the keypad text model and its copy are pure and run for real;
  // the keypad itself is a boundary, and the category advisor (rules, then an
  // optional on-device model) answers "no suggestion" as it does off-device.
  local('@/lib/amount-keypad','src/lib/amount-keypad.ts');
  local('@/lib/motion-android-copy','src/lib/motion-android-copy.ts');
  deps['@/components/ui/amount-keypad']={AmountKeypad:p=>jsx('AmountKeypad',p),KeypadAmountDisplay:p=>jsx('KeypadAmountDisplay',p)};
  deps['@/lib/on-device-category']={categoryAdvisor:{suggest:async()=>({kind:'none',reason:'harness'}),clear(){}}};
  local('@/components/wafra-logo');
  local('@/components/recap/story-art');
  local('@/lib/ledger-light-copy','src/lib/ledger-light-copy.ts');
  local('@/components/history-reading-status');
  local('@/lib/money-picture-progress','src/lib/money-picture-progress.ts');
  local('@/components/money-picture-progress');
  local('@/components/transfer-review-notice');
  // Design language E: the band palette resolves from the real theme; the
  // scaffold renders its band content and sheet as children so tests reach
  // both; the pattern is its own subscribed component (pattern.test.cjs).
  deps['@/hooks/use-band']={useBand:(id)=>themes.BandPalettes[options.theme??'light'][id],useBandScheme:()=>options.theme??'light'};
  deps['@/hooks/use-theme'].ThemeScope={Provider:'ThemeScope'};
  deps['@/components/ui/band-scaffold']={BandScaffold:p=>jsx('BandScaffold',{...p,children:[p.bandContent,p.children]}),useBandBottomInset:()=>10,BAND_GUTTER:20};
  deps['@/components/ui/your-pattern']={YourPattern:p=>jsx('YourPattern',p)};
  local('@/components/ui/band/band-figure');local('@/components/ui/band/stat-tile');local('@/components/ui/band/week-tiles');
  // The everyday screens in language E (Spending, Transactions, Add, the
  // entry, filter and limit sheets): their band pieces and pure helpers run
  // from source.
  local('@/lib/band-copy','src/lib/band-copy.ts');local('@/lib/limit-status','src/lib/limit-status.ts');
  local('@/lib/everyday-band-copy','src/lib/everyday-band-copy.ts');
  local('@/lib/spending-compare','src/lib/spending-compare.ts');local('@/lib/category-colors','src/lib/category-colors.ts');
  // The coin toolkit (Spending's coins, Home's budget stack, goals, transfers, bills, cards, limits).
  local('@/lib/coin-math','src/lib/coin-math.ts');local('@/components/ui/coins/coin-motion','src/components/ui/coins/coin-motion.ts');
  local('@/lib/spending-calendar-tiles','src/lib/spending-calendar-tiles.ts');local('@/components/ui/coins/coin-disc');local('@/components/ui/coins/coin-stack');local('@/components/ui/coins/coin-token');
  local('@/components/ui/band/band-segmented');local('@/components/ui/band/band-chip');local('@/components/ui/band/share-bar');
  local('@/components/ui/band/glyph-tile');local('@/components/ui/band/status-bar');local('@/components/ui/band/e-button');local('@/components/ui/controls');
  // Transfers' select mode: the tick box its rows and group rows draw.
  local('@/components/transfers/transfer-select-mark');
  // The category creation form uses the real field/button and band palette;
  // load it only after those existing UI boundaries are ready.
  local('@/components/ui/category-chips');
  local('@/components/spending/spending-band');
  // The limit dial's drag is native; its steppers and adjustable actions run.
  native.PanResponder={create:()=>({panHandlers:{}})};
  local('@/components/ui/band/dial-limit');
  local('@/components/add-band-field');
  // Bills and Accounts in language E: the band pieces they use, their pure
  // layout figures and the band's own copy run from source.
  local('@/lib/money-places-band','src/lib/money-places-band.ts');
  local('@/components/money-places/key-value-rows');local('@/components/bills/bill-history-tiles');
  local('@/components/transaction-row');local('@/components/reference-home-summary');
  local('@/components/spending/spending-overview');local('@/components/spending/spending-trends');local('@/components/spending/spending-calendar');
  local('@/components/bills/bills-segment-control');local('@/components/bills/payment-agenda');local('@/components/bills/bills-timeline');local('@/components/wallet/balance-overview');local('@/components/wallet/account-groups');
  deps['react-native-safe-area-context']={useSafeAreaInsets:()=>({top:0,bottom:10,left:0,right:0})};
  deps['@/components/ui/tab-bar-metrics']={useTabBarMetrics:()=>({measuredHeight:78,setMeasuredHeight(){}})};
  require('./tab-gesture-harness.cjs')(deps);
  local('@/components/tab-bar');
  // Home v3: the Spent hero, the transactions list and the Needs you pill
  // from source, and the saved layout every case starts from (home-v3-harness.cjs).
  require('./home-v3-harness.cjs').installHomeV3(deps,{load,jsx,language:lang,events,options,globals:{Date:Clock}});
  function loadDetail() {
    // Reading a stored original is pure; use the shipping reader.
    deps['@/lib/fx'].originalMoneyOf=require('../build/fx.js').originalMoneyOf;
    deps['@/lib/sms-parser']={overrideFitsDirection:()=>false};
    deps['@/lib/uncategorised']={overrideAppliesTo:()=>false};
    deps['@/components/ui/section-header']={SectionHeader:p=>jsx('SectionHeader',p)};
    local('@/components/ui/layout');
    // The save path is the hook's own suite; here it records the answer and returns the configured outcome.
    deps['@/hooks/use-transfer-answer']={useTransferAnswer:()=>({busy:!!options.answerBusy,
      answer:async args=>{events.push(['answer',args]);return options.answerResult??'saved';}})};
    local('@/lib/transfer-answer','src/lib/transfer-answer.ts');
    local('@/components/transfers/transfer-answer-choices');
    local('@/lib/refund-comparison','src/lib/refund-comparison.ts');
    local('@/components/refund-comparison');
    local('@/components/entry-detail-sheet');
  }
  const renderDetail=(transaction=state.transactions[1],props={})=>{hookIndex=0;loadDetail();return deps['@/components/entry-detail-sheet'].EntryDetailSheet({transaction,onClose:()=>events.push(['close']),...props});};
  const render=screen=>{hookIndex=0;const file=screen==='home'?'src/screens/journal-home-screen.tsx':screen==='stats'?'src/app/stats.tsx':`src/app/(tabs)/${screen}.tsx`;
    return load(path.join(root,file),deps,{Date:Clock}).default();};
  const tabTree=screen=>deps['@/components/tab-bar'].WafraTabBar({state:{index:['home','flow','bills','wallet'].indexOf(screen),routes:['index','flow','bills','wallet'].map(name=>({key:name,name}))},navigation:{emit:()=>({defaultPrevented:false}),navigate:name=>events.push(['route',name])}});
  return {render,renderDetail,tabTree,events,deps,theme,lang,jsx,state,format,local};
}
function walk(node,out=[]){if(Array.isArray(node))node.forEach(n=>walk(n,out));else if(node&&typeof node==='object'){out.push(node);walk(node.props?.children,out);walk(node.props?.footer,out);}return out}
function text(node){if(typeof node==='boolean')return '';return Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):node??''}
module.exports={createHarness,walk,text};
