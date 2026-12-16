FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund --silent
COPY . .
ARG VITE_DEV_QUICK_LOGIN=true
ENV VITE_DEV_QUICK_LOGIN=$VITE_DEV_QUICK_LOGIN
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
