# 中大通微信小程序云开发版（并行版本）

这个目录是从现有阿里云版结构平移出来的 **微信云开发版**，不改动你当前线上（ECS + Nginx + PM2）项目。

## 目标

- 保留你现有权限规则：
  - `PLATFORM_ADMIN`：创建企业母账号/子账号、禁用登录、改密码、删账号
  - `ADMIN`（企业母账号）：仅新建/删除订单
  - `SUB_ACCOUNT`（企业子账号）：仅查看上级母账号创建的订单、仅改订单状态
- 账号密码登录（由平台管理员控制可登录）
- 订单支持本地图片上传（走微信云存储 `fileID`）
- 同库多租户（`tenantId` 隔离）

## 目录结构

```text
miniapp-cloud/
  cloudfunctions/
    api/
      index.js
      package.json
  miniprogram/
    app.js
    app.json
    app.wxss
    utils/
      api.js
      session.js
      constants.js
    pages/
      login/
      platform/
      orders-admin/
      orders-sub/
      create-order/
  project.config.json
```

## 和原阿里云版的模块映射

- 原 `auth` 路由 -> 云函数 `api` 的 `module=auth`
- 原 `platform` 路由 -> 云函数 `api` 的 `module=platform`
- 原 `orders` 路由 -> 云函数 `api` 的 `module=orders`
- 原 MySQL 表 -> 云开发数据库集合：
  - `users`
  - `tenants`
  - `orders`
  - `sessions`

## 上云步骤（微信开发者工具）

1. 新建/选择云开发环境（例如 `zdt-prod`）。
2. 在云数据库创建集合：
   - `users`
   - `tenants`
   - `orders`
   - `sessions`
3. 上传云函数：
   - 目录：`miniapp-cloud/cloudfunctions/api`
   - 云函数名：`api`
4. 云函数环境变量建议配置：
   - `BOOTSTRAP_KEY`：初始化平台管理员密钥（必配）
   - `SESSION_TTL_HOURS`：例如 `24`
5. 在小程序 `app.js` 里把 `env` 改成你的云环境 ID。
6. 在微信开发者工具里导入目录：
   - `miniapp-cloud/`
   - 小程序根目录：`miniprogram/`
   - 云函数根目录：`cloudfunctions/`
7. 首次使用：
   - 登录页使用“初始化平台管理员”创建第一个 `PLATFORM_ADMIN`
   - 再用平台管理员创建母账号和子账号

## 数据字段约定

### users

- `account` string（全局唯一）
- `passwordHash` string（PBKDF2）
- `passwordPlain` string（按你当前需求展示密码）
- `role` enum: `PLATFORM_ADMIN` | `ADMIN` | `SUB_ACCOUNT`
- `tenantId` string | null
- `managerUserId` string | null
- `ownerCode` string | null
- `allowLogin` boolean
- `createdAt` Date
- `updatedAt` Date

### tenants

- `name` string
- `code` string
- `createdAt` Date
- `updatedAt` Date

### orders

- `tenantId` string
- `content` string
- `ownerCode` string
- `status` enum: `COMPLETED` | `TODO` | `OUT_OF_STOCK` | `IN_PROGRESS`
- `imageFileID` string | null
- `createdByUserId` string
- `createdAt` Date
- `updatedAt` Date

### sessions

- `token` string
- `userId` string
- `role` string
- `tenantId` string | null
- `managerUserId` string | null
- `expiresAt` Date
- `createdAt` Date

## 说明

- 这个版本是可直接迭代的基础版，后续你可以在不动现有阿里云系统的前提下，单独迭代小程序端。
- 如果你要，我下一步可以继续给你补：
  - 云数据库索引清单（具体到每个集合）
  - 审计日志集合（谁在什么时候改了状态/删了账号）
  - 生产级初始化脚本（一次性导入初始账号）
