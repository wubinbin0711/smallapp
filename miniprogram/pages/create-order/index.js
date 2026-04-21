const { callApi } = require("../../utils/api");
const { getSession } = require("../../utils/session");
const { STATUS_OPTIONS_NO_ALL } = require("../../utils/constants");

function extFromPath(path) {
  if (!path) return "jpg";
  const dot = path.lastIndexOf(".");
  if (dot < 0) return "jpg";
  return path.slice(dot + 1).toLowerCase() || "jpg";
}

Page({
  data: {
    content: "",
    ownerCode: "1",
    statusOptions: STATUS_OPTIONS_NO_ALL,
    statusIndex: 0,
    imageFileID: "",
    imageTempPath: "",
    submitting: false
  },

  onShow() {
    const session = getSession();
    if (!session || !session.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (session.user.role !== "ADMIN") {
      wx.showToast({ title: "无权限", icon: "none" });
      wx.navigateBack();
    }
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  onStatusChange(e) {
    this.setData({ statusIndex: Number(e.detail.value) });
  },

  async onChooseImage() {
    try {
      const chooseRes = await wx.chooseMedia({
        count: 1,
        mediaType: ["image"],
        sourceType: ["album", "camera"]
      });
      const file = chooseRes.tempFiles[0];
      const tempPath = file.tempFilePath;
      const ext = extFromPath(tempPath);
      const cloudPath = `orders/${Date.now()}-${Math.floor(Math.random() * 100000)}.${ext}`;
      wx.showLoading({ title: "上传中..." });
      const uploadRes = await wx.cloud.uploadFile({
        cloudPath,
        filePath: tempPath
      });
      this.setData({
        imageFileID: uploadRes.fileID,
        imageTempPath: tempPath
      });
      wx.hideLoading();
      wx.showToast({ title: "图片已上传", icon: "success" });
    } catch (_error) {
      wx.hideLoading();
    }
  },

  async onSubmit() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      const status = this.data.statusOptions[this.data.statusIndex].value;
      await callApi("orders", "create", {
        content: this.data.content,
        ownerCode: this.data.ownerCode,
        status,
        imageFileID: this.data.imageFileID || undefined
      });
      wx.showToast({ title: "订单已创建", icon: "success" });
      setTimeout(() => wx.navigateBack(), 300);
    } catch (error) {
      wx.showToast({ title: error.message || "创建失败", icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
