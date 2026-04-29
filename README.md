# 内容生产 Agent 工作台

这是一个可上传 GitHub 的轻量前后端软件，用于模拟并落地内容生产 Agent 流程。用户输入品牌定位、目标人群、历史高表现内容、事实依据和目标平台后，系统会输出选题池、初稿、多平台改写、标题优化、审校结果和排期建议。

## 功能

- 选题 Agent：基于品牌定位、痛点和历史内容生成选题池
- 初稿 Agent：生成结构化正文、段落和行动建议
- 改写 Agent：输出小红书、公众号、商品详情页、短视频脚本版本
- 标题 Agent：生成标题备选并标注使用场景
- 审校 Agent：检查数字依据、语气风险和链路完整度
- 排期 Agent：按平台给出发布时间和执行事项
- 一键复制：导出完整结果，便于进入人工终审和发布

## 本地运行

```bash
npm run dev
```

打开：

```text
http://127.0.0.1:3000
```

## 接口

```text
GET  /api/health
GET  /api/template
POST /api/generate
```

## 模型增强

默认使用本地规则链路，无需任何依赖或密钥。若要启用模型增强，可以设置环境变量：

```bash
export OPENAI_API_KEY="你的 API Key"
export OPENAI_MODEL="gpt-5.4"
npm run dev
```

前端选择“模型增强”后，后端会调用 OpenAI Responses API；调用失败时会自动回退到本地链路。可参考 `.env.example` 配置本地环境变量，不要把真实密钥提交到 GitHub。

## 项目结构

```text
.
├── public
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── package.json
├── README.md
├── .env.example
└── server.js
```
