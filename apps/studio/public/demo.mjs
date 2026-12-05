import {emptyProject,newGovernor,newState,newSignal} from './model.mjs';
export const demoProject = () => {
 const p=emptyProject(),g=newGovernor('AuthGovernor');
 const login=newState('login'),loading=newState('loading'),session=newState('session');
 login.kind='transaction';login.initial='""';loading.kind='common';loading.initial='false';session.kind='consequence';session.initial='""';
 const start=newSignal('startLoading');start.children=[newSignal('prepare'),newSignal('validate')];start.writes=[{target:'loading',expression:'true',mode:'silent'}];start.emit=['loading'];
 const first=newSignal('authenticate');first.writes=[{target:'session',expression:'context.value',mode:'silent'}];
 const second=newSignal('fallback');second.writes=[{target:'session',expression:'"guest"',mode:'silent'}];
 const finish=newSignal('finish');finish.writes=[{target:'loading',expression:'false',mode:'silent'}];finish.emit=['session','loading'];
 login.signals=[start,first,second,finish];login.parallel=[{indices:[1,2],priority:'return candidates[0]?.value;'}];
 g.states=[login,loading,session];p.governors=[g];return p;
};