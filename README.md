# M7 · 三维外观模型

![M7 沙棕色展示模型](M7.jpg)

**快速查看**　下载 [M7-Lite.html](M7-Lite.html) 后，用新版 Chrome 或 Edge 打开即可离线浏览。拖动旋转，滚轮或双指缩放。底部可以切换视角、隐藏瞄具或复位。

| 文件 | 用途 | 大小 |
| --- | --- | ---: |
| [M7-Lite.glb](M7-Lite.glb) | 在支持 Draco 的三维软件中导入 | 1.37 MB |
| [M7-Lite.html](M7-Lite.html) | 内嵌模型及解码器的独立查看器 | 2.01 MB |
| [M7.blend](M7.blend) | 在 Blender 中编辑模型、材质和摄影棚灯光 | 0.76 MB |
| [M7.jpg](M7.jpg) | 3200 × 1440 渲染预览 | 0.28 MB |

## 模型说明

这是按公开照片制作的静态展示模型，比例经过美术调整，不含内部机械结构。外观参考了[美军公布的 M7 照片](https://commons.wikimedia.org/wiki/File:M7_Rifle.png)。

GLB 共 10 个分组、18 种材质和 320,623 个三角面。使用 `KHR_draco_mesh_compression` 压缩，保留原版的三角面数量，顶点位置与法线经过量化。已在 Blender 5.2.5 中重新导入验证。若软件不支持 Draco，可使用 Blender 源文件。

离线查看器内嵌 Three.js 和 Google Draco，授权声明保存在 HTML 文件内。
