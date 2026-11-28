# 仓图智策 · 最小镜像
# Key 全部来自运行时环境变量，不烘进镜像层
FROM node:20-alpine

WORKDIR /app

# 只复制运行所需文件，避免 .env / .git 进入镜像
COPY index.html server.mjs ./
COPY preview.jpg README.md ./
COPY package.json ./

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

USER node

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
