# 字卡 Docker 映像：用 nginx 提供靜態網頁
# 在專案根目錄建置：docker build -f deploy/docker/Dockerfile -t wordcard .
FROM nginx:1.27-alpine

COPY deploy/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html app.js style.css manifest.json /usr/share/nginx/html/

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
