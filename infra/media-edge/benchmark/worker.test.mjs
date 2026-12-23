import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const token="synthetic-benchmark-token";
const request=(query,auth=token)=>new Request("http://localhost/benchmark?"+query,{
 method:"POST",headers:{Authorization:"Bearer "+auth,"Content-Length":"3"},body:new Uint8Array([1,2,3])});
test("no credentials and invalid parameters cannot invoke Images",async()=>{
 const env={BENCHMARK_TOKEN:token,IMAGES:{input(){throw Error("should not be invoked")}}};
 assert.equal((await worker.fetch(request("edge=320&format=image/png","wrong"),env)).status,404);
 assert.equal((await worker.fetch(request("edge=321&format=image/png"),env)).status,400);
 assert.equal((await worker.fetch(request("edge=320&format=image/png&quality=100"),env)).status,400);
});
test("fixed transformations, no cache, explicit lossless candidate",async()=>{
 const calls=[];
 const handle={transform(options){calls.push(options);return this},async output(options){calls.push(options);return {response:()=>new Response(new Uint8Array([1]),{headers:{"Content-Type":"image/webp"}})}}};
 const result=await worker.fetch(request("edge=1280&format=image/webp&quality=100"),{BENCHMARK_TOKEN:token,IMAGES:{input(){return handle}}});
 assert.equal(result.status,200);
 assert.equal(result.headers.get("Cache-Control"),"no-store");
 assert.deepEqual(calls,[{width:1280,height:1280,fit:"scale-down"},{format:"image/webp",quality:100}]);
});
