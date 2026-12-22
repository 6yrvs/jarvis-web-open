import {DatabaseSync} from 'node:sqlite';
export function makeDB(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON');
 function prepare(sql){
  function bound(params=[]){
   return {
    bind(...p){return bound(p)},
    first(){return sqlite.prepare(sql).get(...params)||null},
    run(){
     const stmt=sqlite.prepare(sql);
     if(stmt.columns().length)return {results:stmt.all(...params),meta:{}};
     return {results:[],meta:{changes:stmt.run(...params).changes}};
    }
   }
  }
  return bound();
 }
 return {prepare,batch(statements){
   sqlite.exec('BEGIN');
   try{const r=statements.map(s=>s.run());sqlite.exec('COMMIT');return r}
   catch(e){sqlite.exec('ROLLBACK');throw e}
 }};
}
