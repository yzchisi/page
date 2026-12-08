export async function onRequestPost(context) {
  const { request, env } = context;

  // ========== 新增：IP 限流防护（写入接口 20 次/天） ==========
  // 1. 获取用户真实IP
  const clientIP = request.headers.get('CF-Connecting-IP');
  if (!clientIP) {
    return Response.json({ code: -1, msg: "无法验证访问来源" });
  }

  // 2. 按IP+日期生成限流Key
  const today = new Date().toISOString().split('T')[0];
  const limitKey = `save_score_limit_${clientIP}_${today}`;

  // 3. 读取并校验限流次数
  const DAILY_SAVE_LIMIT = 20; // 可按需调整，建议不超过50
  let requestCount = 0;
  try {
    const storedCount = await env.KV_NAMESPACE.get(limitKey);
    requestCount = storedCount ? parseInt(storedCount) : 0;
  } catch (e) {
    console.error('KV 读取失败：', e);
    return Response.json({ code: -1, msg: "服务临时异常，请稍后再试" });
  }

  // 4. 超过次数则拦截
  if (requestCount >= DAILY_SAVE_LIMIT) {
    return Response.json({ 
      code: -1, 
      msg: `今日修改次数已达上限（${DAILY_SAVE_LIMIT} 次），请明日再试` 
    });
  }

  // ========== 原有业务逻辑（完全保留，无需修改） ==========
  try {
    const body = await context.request.json();
    const { apiSecret, examId, total, sub1, sub2, sub3, sub4 } = body;

    // 校验接口密钥
    if (apiSecret !== context.env.API_SECRET) {
      return Response.json({ code: -1, msg: "非法访问" });
    }

    // 校验准考证号
    if (!examId) {
      return Response.json({ code: -1, msg: "缺少准考证号" });
    }

    // 更新数据库
    const db = context.env.DB;
    await db.prepare(`
      UPDATE users
      SET total=?, sub1=?, sub2=?, sub3=?, sub4=?
      WHERE examId = ?
    `).bind(total, sub1, sub2, sub3, sub4, examId).run();

    // ========== 新增：更新限流计数（仅成功保存后） ==========
    await env.KV_NAMESPACE.put(limitKey, (requestCount + 1).toString(), {
      expirationTtl: 86400 // 24小时自动过期
    });

    return Response.json({ code: 1, msg: "保存成功" });
  } catch (e) {
    return Response.json({ code: -1, msg: "保存失败：" + e.message });
  }
}
