const STATUS_OPTIONS = [
  { label: "全部状态", value: "" },
  { label: "待完成", value: "TODO" },
  { label: "进行中", value: "IN_PROGRESS" },
  { label: "缺货", value: "OUT_OF_STOCK" },
  { label: "已完成", value: "COMPLETED" }
];

const STATUS_OPTIONS_NO_ALL = STATUS_OPTIONS.filter((item) => item.value);

const ROLE_HOME = {
  PLATFORM_ADMIN: "/pages/platform/index",
  ADMIN: "/pages/orders-admin/index",
  SUB_ACCOUNT: "/pages/orders-sub/index"
};

const ROLE_LABEL = {
  PLATFORM_ADMIN: "超级管理员",
  ADMIN: "企业母账号",
  SUB_ACCOUNT: "企业子账号"
};

function statusLabel(status) {
  const found = STATUS_OPTIONS.find((item) => item.value === status);
  return found ? found.label : status || "-";
}

module.exports = {
  STATUS_OPTIONS,
  STATUS_OPTIONS_NO_ALL,
  ROLE_HOME,
  ROLE_LABEL,
  statusLabel
};
