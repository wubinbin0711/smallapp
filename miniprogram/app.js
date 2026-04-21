App({
  globalData: {
    session: null
  },
  onLaunch() {
    wx.cloud.init({
      env: "replace-with-your-cloud-env-id",
      traceUser: true
    });
    const session = wx.getStorageSync("zdt_session");
    if (session && session.token) {
      this.globalData.session = session;
    }
  }
});
