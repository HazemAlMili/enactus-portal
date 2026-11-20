'use strict';
const file=require.resolve('./real-counters-after.cjs');
delete require.cache[file];
module.exports=require(file);
