FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund --silent
COPY . .
ARG VITE_DEV_QUICK_LOGIN=true
ARG VITE_DEV_ACCOUNTANT_USERNAME=acc01
ARG VITE_DEV_ACCOUNTANT_PASSWORD=Admin@1234
ENV VITE_DEV_QUICK_LOGIN=$VITE_DEV_QUICK_LOGIN
ENV VITE_DEV_ACCOUNTANT_USERNAME=$VITE_DEV_ACCOUNTANT_USERNAME
ENV VITE_DEV_ACCOUNTANT_PASSWORD=$VITE_DEV_ACCOUNTANT_PASSWORD
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
