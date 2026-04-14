/**
 * 图标转换脚本 - 将SVG转换为ICO格式
 * 使用方法: node scripts/convert-icons.js
 */

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const assetsDir = path.join(__dirname, '..', 'frontend', 'src', 'assets');

// ICO文件需要的尺寸
const icoSizes = [16, 32, 48, 256];

async function convertSvgToIco(svgPath, outputPath) {
    const svgBuffer = fs.readFileSync(svgPath);
    
    // 生成多尺寸PNG
    const pngBuffers = [];
    for (const size of icoSizes) {
        const pngBuffer = await sharp(svgBuffer)
            .resize(size, size)
            .png()
            .toBuffer();
        pngBuffers.push({ size, buffer: pngBuffer });
    }
    
    // 生成ICO文件
    // ICO格式: 头部 + 目录条目 + PNG数据
    const images = [];
    let offset = 6 + (icoSizes.length * 16); // 头部6字节 + 每个目录条目16字节
    
    for (const { size, buffer } of pngBuffers) {
        images.push({
            size,
            data: buffer,
            offset,
            length: buffer.length
        });
        offset += buffer.length;
    }
    
    // 计算ICO文件大小
    const totalSize = offset;
    const icoBuffer = Buffer.alloc(totalSize);
    
    // ICO头部 (6字节)
    icoBuffer.writeUInt16LE(0, 0);           // 保留字
    icoBuffer.writeUInt16LE(1, 2);           // 类型 (1=ICO)
    icoBuffer.writeUInt16LE(icoSizes.length, 4); // 图片数量
    
    // 目录条目 (每个16字节)
    let entryOffset = 6;
    for (const img of images) {
        icoBuffer.writeUInt8(img.size === 256 ? 0 : img.size, entryOffset);      // 宽度
        icoBuffer.writeUInt8(img.size === 256 ? 0 : img.size, entryOffset + 1);  // 高度
        icoBuffer.writeUInt8(0, entryOffset + 2);                                // 颜色数
        icoBuffer.writeUInt8(0, entryOffset + 3);                                // 保留字
        icoBuffer.writeUInt16LE(1, entryOffset + 4);                            // 颜色平面
        icoBuffer.writeUInt16LE(32, entryOffset + 6);                           // 每像素位数
        icoBuffer.writeUInt32LE(img.length, entryOffset + 8);                   // 图片数据大小
        icoBuffer.writeUInt32LE(img.offset, entryOffset + 12);                 // 图片数据偏移
        entryOffset += 16;
    }
    
    // 写入图片数据
    for (const img of images) {
        img.data.copy(icoBuffer, img.offset);
    }
    
    fs.writeFileSync(outputPath, icoBuffer);
    console.log(`Created: ${outputPath}`);
}

async function main() {
    if (!fs.existsSync(assetsDir)) {
        console.error('Assets directory not found:', assetsDir);
        process.exit(1);
    }
    
    // SVG文件列表
    const svgFiles = [
        '音乐标注系统',
        '用户',
        '设置',
        '搜索',
        '喜欢like',
        '喜欢liked',
        '主页',
        '本地上传',
        'AI分析',
        '歌单分析',
        '个性推荐',
        'icon-曲库'
    ];
    
    console.log('Converting SVG to ICO...\n');
    
    for (const name of svgFiles) {
        const svgPath = path.join(assetsDir, `${name}.svg`);
        const icoPath = path.join(assetsDir, `${name}.ico`);
        
        if (fs.existsSync(svgPath)) {
            try {
                await convertSvgToIco(svgPath, icoPath);
            } catch (err) {
                console.error(`Failed to convert ${name}.svg:`, err.message);
            }
        } else {
            console.warn(`Skipped: ${name}.svg not found`);
        }
    }
    
    console.log('\nDone! All ICO files created.');
}

main().catch(console.error);
