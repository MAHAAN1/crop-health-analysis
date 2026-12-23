import { expect,it } from 'vitest';
import route from '../../api/field-analysis.mjs';

it('loads the standalone deployed bundle and rejects wrong method and unauthenticated requests',async()=>{
  const url='https://example.com/api/field-analysis';
  const get=await route.fetch(new Request(url));
  expect(get.status).toBe(405);
  const post=await route.fetch(new Request(url,{method:'POST',body:'{}'}));
  expect(post.status).toBe(401);
  expect(await post.json()).toMatchObject({error:'Sign in to compare a field.'});
});
