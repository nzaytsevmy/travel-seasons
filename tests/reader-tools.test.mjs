import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExample as evaluate } from '../src/utils/reader-tools.js';
test('layovers include both directions and airport formalities, never promise that a traveller can leave',()=>{
  assert.equal(evaluate('connection',['10','30','75','90','105','150','30']).value,180);
  assert.equal(evaluate('connection',['4','0','60','45','60','90','0']).value,-15);
  assert.equal(evaluate('connection',['2','0','30','20','20','50','0']).value,0);
  assert.ok(evaluate("connection",["168","1","0","0","0","0","0"]).error);
  for(const invalid of ['60','-1','0.5','4e2',''])assert.ok(evaluate('connection',['5',invalid,'0','0','0','0','0']).error);
});
test('reservation price includes prepayment exactly once, refundable deposit stays separate',()=>{
  assert.deepEqual(evaluate('stay',['12 500,30','2500.29','0','3000']).amounts,[1000001,1300001,1250030]);
  assert.deepEqual(evaluate('stay',['500','500','250','0']).amounts,[0,25000,75000]);
  for(const wrong of ['-1','0.009','1e9','10,0.1','1 4','<svg>','Infinity'])assert.ok(evaluate('stay',['500',wrong,'0','0']).error);
  assert.ok(evaluate('stay',['100','101','0','0']).error);
});
test('operator rate applied only to foreign balance, accepts comma, compares quoted rates',()=>{
  assert.deepEqual(evaluate('rate',['100.25','90,0200','89.5']).amounts,[902451,897238,5213]);
  assert.deepEqual(evaluate('rate',['1','81,001','82']).amounts,[8100,8200,-100]);
  assert.ok(evaluate('rate',['0','90','90']).error);
  assert.ok(evaluate('rate',['999999999999999','90','90']).error);
});
test('two offers compare the same party and count only uncovered expenses',()=>{
  assert.deepEqual(evaluate('offers',['10000','11900','1200','0','2000','0','49,99','50']).amounts,[1324999,1195000,129999]);
  assert.deepEqual(evaluate('offers',['1','2','0','0','0','0','0','0']).amounts,[100,200,-100]);
  for(const invalid of ['','-1','1e9','0.009'])assert.ok(evaluate('offers',['1','2','0','0','0','0','0',invalid]).error);
  assert.ok(evaluate('offers',['0','1','0','0','0','0','0','0']).error);
});
