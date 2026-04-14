/**
 * Redis 缓存测试脚本
 * 
 * 运行方式: node test-cache.js
 */

const cache = require('./index');
const redis = require('./redis');

async function runTests() {
    console.log('=== Redis 缓存测试 ===\n');

    try {
        // 1. 测试连接
        console.log('1. 测试 Redis 连接...');
        const client = await redis.connect();
        if (redis.isAvailable()) {
            console.log('   ✓ Redis 连接成功\n');
        } else {
            console.log('   ✗ Redis 连接失败（降级模式）\n');
        }

        // 2. 测试基础操作
        console.log('2. 测试基础缓存操作...');
        
        // SET/GET
        const setResult = await cache.set('test:key', { message: 'Hello Redis!' }, 60);
        console.log(`   SET test:key => ${setResult ? '成功' : '失败'}`);
        
        const getResult = await cache.get('test:key');
        console.log(`   GET test:key => ${JSON.stringify(getResult)}`);
        
        // DEL
        await cache.set('test:delete', { data: 'will be deleted' }, 60);
        const delResult = await cache.del('test:delete');
        console.log(`   DEL test:delete => ${delResult ? '成功' : '失败'}`);
        
        // 3. 测试业务缓存
        console.log('\n3. 测试业务缓存...');
        
        // 搜索缓存
        const searchResult = await cache.setSearchResult('test song', [
            { id: 1, name: 'Test Song' }
        ]);
        console.log(`   搜索缓存 SET => ${searchResult ? '成功' : '失败'}`);
        
        const cachedSearch = await cache.getSearchResult('test song');
        console.log(`   搜索缓存 GET => ${cachedSearch ? '命中' : '未命中'}`);
        
        // 歌曲详情缓存
        const detailResult = await cache.setSongDetail('12345', {
            id: '12345',
            name: '测试歌曲',
            artist: '测试艺术家'
        });
        console.log(`   歌曲详情缓存 SET => ${detailResult ? '成功' : '失败'}`);
        
        const cachedDetail = await cache.getSongDetail('12345');
        console.log(`   歌曲详情缓存 GET => ${cachedDetail ? '命中' : '未命中'}`);
        
        // 4. 测试 TTL
        console.log('\n4. 测试 TTL 配置...');
        console.log(`   搜索缓存 TTL: ${cache.DEFAULT_TTL.SEARCH}s`);
        console.log(`   歌曲详情 TTL: ${cache.DEFAULT_TTL.SONG_DETAIL}s`);
        console.log(`   歌单缓存 TTL: ${cache.DEFAULT_TTL.PLAYLIST}s`);
        console.log(`   热歌榜 TTL: ${cache.DEFAULT_TTL.HOT_CHART}s`);
        
        // 5. 清理测试数据
        console.log('\n5. 清理测试数据...');
        await cache.del('test:key');
        await cache.del('test:delete');
        await cache.del('cache:search:test song');
        await cache.del('cache:song:12345');
        console.log('   ✓ 清理完成\n');

        console.log('=== 测试完成 ===');
    } catch (error) {
        console.error('测试失败:', error.message);
    } finally {
        await redis.close();
    }
}

runTests();