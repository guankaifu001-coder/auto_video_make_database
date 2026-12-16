import test from 'node:test';import assert from 'node:assert/strict';
import {libraryImageUrl} from '../demo/library-card.mjs';
test('Chinese product URLs hit exact cache before URL encoding',()=>{const original='http://192.168.0.97:8088/pic/宠物家具/A.jpg';const cache=u=>u===original?'catalog/product-images/a.webp':u;assert.equal(libraryImageUrl({images:[original]},cache,x=>'/api/media/'+x,'http://localhost:3014/'),'http://localhost:3014/catalog/product-images/a.webp');});
test('uploaded media uses current backend instead of a stale port',()=>{assert.equal(libraryImageUrl({url:'http://localhost:3015/api/media/abc',mediaId:'abc'},x=>x,id=>'http://localhost:3017/api/media/'+id,'http://localhost:3014/'),'http://localhost:3017/api/media/abc');});
test('missing or unsafe preview stays empty',()=>{assert.equal(libraryImageUrl({},x=>x,x=>x,'http://localhost/'),'');assert.equal(libraryImageUrl({url:'javascript:alert(1)'},x=>x,x=>x,'http://localhost/'),'');});
