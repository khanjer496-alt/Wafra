'use strict';
// Execute real presentation components with named native/service substitutes.
// These tests are not native rendering or physical-device validation.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const { createWorkflowHarness } = require('../workflows/workflow-harness.cjs');
const flatten = value => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));
const style = node => flatten(typeof node.props.style === 'function' ? node.props.style({pressed:false}) : node.props.style);
const lum = hex => {
 const c=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return c[0]*.2126+c[1]*.7152+c[2]*.0722;
};
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
for(const theme of ['light','dark']) {
 test(`${theme}: unfocused and focused input boundaries meet contrast floor`,()=>{
  for(const focused of [false,true]) {
   const h=createHarness({theme,states:{0:focused}});
   const tree=h.deps['@/components/ui/text-field'].TextField({label:'Amount',value:'12.50',numeric:true,onChangeText(){}},null);
   // Focus is signalled by the primary accent border; both states must stay above the 3:1 non-text floor.
   const border=focused?h.theme.primary:h.theme.controlBorder;
   const frames=walk(tree).filter(n=>style(n).borderColor===border&&style(n).backgroundColor);
   assert.equal(frames.length,1,`${focused?'focused':'unfocused'} frame`);assert.ok(contrast(style(frames[0]).borderColor,style(frames[0]).backgroundColor)>=3,`${focused?'focused':'unfocused'} contrast`);
  }
 });
 test(`${theme}: segment selection, labels and touch targets survive large text`,()=>{
  const h=createHarness({theme,largeText:true});
  const tree=h.deps['@/components/ui/segmented-control'].SegmentedControl({label:'Spending',value:'a',segments:[{value:'a',label:'Categories'},{value:'b',label:'Activity'}],onChange:v=>h.events.push(['select',v])});
  assert.equal(style(tree).flexDirection,'column');assert.equal(tree.props.role,'tablist');
  const tabs=walk(tree).filter(n=>n.props.accessibilityRole==='tab');assert.equal(tabs.length,2);
  assert.equal(tabs[0].props.accessibilityState.selected,true);assert.equal(tabs[1].props.accessibilityState.selected,false);
  for(const tab of tabs)assert.ok(style(tab).minHeight>=48);
  assert.ok(contrast(style(tabs[0]).backgroundColor,style(tree).backgroundColor)>=3);
  tabs[1].props.onPress();assert.deepEqual(h.events,[['select','b']]);
 });
}
for(const language of ['en','ar']) {
 test(`${language}: unknown balance differs from an exact known zero`,()=>{
  const make=known=>{
   const h=createHarness({language});
   return h.deps['@/components/wallet/balance-overview'].BalanceOverview({palette:h.deps['@/hooks/use-band'].useBand('accounts'),language,sourceNote:'Source fixture',creditCardCount:0,largeText:true,balanceCoverageText:'Coverage fixture',balanceFils:0,knownBalanceCount:known,activeSourceCount:1,onAddAccount(){}});
  };
  assert.match(text(make(0)),/—/);assert.doesNotMatch(text(make(1)),/—/);assert.match(text(make(1)),/0\.00/);
 });
 test(`${language}: balance overview stays focused on recorded account balances`,()=>{
  const h=createHarness({language,largeText:true});
  const tree=h.deps['@/components/wallet/balance-overview'].BalanceOverview({palette:h.deps['@/hooks/use-band'].useBand('accounts'),language,sourceNote:'Source fixture',creditCardCount:1,largeText:true,balanceCoverageText:'Coverage fixture',balanceFils:125,knownBalanceCount:1,activeSourceCount:1,onAddAccount(){}});
  assert.equal(walk(tree).filter(n=>n.props.onPress).length,0,'an existing account should not expose unrelated dues/cash-flow navigation inside the balance hero');
  assert.match(text(tree),/1\.25/);
  assert.match(text(tree),/Coverage fixture/);
 });
 test(`${language}: setup checklist exposes status and a usable hit target`,()=>{
  const h=createHarness({language});const C=h.local('@/components/ios-message-setup/checklist-row').ChecklistRow;
  for(const status of ['not-started','in-progress','complete','skipped']) {
   const tree=C({title:'Fixture',status,expanded:true,onPress:()=>h.events.push(['open']),children:null});
   const b=walk(tree).find(n=>n.props.onPress);assert.ok(style(b).minHeight>=44);
   // VoiceOver reads the status once, as the value; the label carries title and detail only.
   assert.ok(b.props.accessibilityValue.text.length>0);assert.equal(b.props.accessibilityLabel,'Fixture');
   assert.equal(b.props.accessibilityState.expanded,true);
   b.props.onPress();
  }
  assert.equal(h.events.length,4);
  const deferred=walk(C({title:'Fixture',status:'skipped',statusLabel:'Skipped',expanded:false,onPress(){}})).find(n=>n.props.onPress);
  assert.equal(deferred.props.accessibilityValue.text,'Skipped');
 });
 test(`${language}: welcome example pattern is display-only and never writes the ledger`,()=>{
  // Design language E: Welcome shows an example pattern (labelled and spoken
  // as an example) instead of the regional money scene.
  // states[6] is the gate's `resumeReady`, by hook order — see workflow-ui.test.cjs.
  const h=createWorkflowHarness({language,state:{onboarded:false,marketId:'AE'},states:{6:true}}),tree=h.renderScreen('onboarding');
  const words=h.deps['@/lib/onboarding-e-copy'].onboardingECopy(language);
  const example=walk(tree).find(n=>n.props.testID==='onboarding-example-pattern');assert.ok(example);
  assert.ok(walk(tree).some(n=>n.props.accessibilityLabel===words.getStarted));
  assert.ok(text(example).includes(words.exampleLabel));
  // The example carries no money and nothing in it is pressable.
  assert.ok(!/\d[\d,]*\.\d\d/.test(text(example)));
  assert.ok(!walk(example).some(n=>n.props.onPress));
  assert.deepEqual(h.events,[]);
 });
}
test('centralized reference translations have equal, nonempty EN/AR keys',()=>{
 const h=createHarness();const tables=h.deps['@/lib/reference-copy'];
 assert.deepEqual(Object.keys(tables).sort(), [
  'accountGroupsCopy', 'entryDetailCopy', 'homeSummaryCopy', 'limitSheetCopy',
  'paymentAgendaCopy', 'periodSheetCopy', 'spendingCopy', 'spendingTrendsCopy',
 ]);
 for(const[name,table]of Object.entries(tables)){
  assert.deepEqual(Object.keys(table.en).sort(),Object.keys(table.ar).sort(),name);
  assert.ok(Object.keys(table.en).length > 0, name);
  for (const [key, en] of Object.entries(table.en)) {
   const ar = table.ar[key];
   assert.equal(typeof en, typeof ar, `${name}.${key}`);
   assert.match(typeof en === 'function' ? en(2, 3) : en, /\S/, `${name}.en.${key}`);
   assert.match(typeof ar === 'function' ? ar(2, 3) : ar, /[\u0600-\u06ff]/, `${name}.ar.${key}`);
  }
 }
});
