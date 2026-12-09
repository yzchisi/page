// 统一封装带 CORS 的返回
function corsJson(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "https://yzchsi.cc.cd",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  // ========== IP 限流防护（写入接口 20 次/天） ==========
  const clientIP = request.headers.get('CF-Connecting-IP');
  if (!clientIP) {
    return corsJson({ code: -1, msg: "无法验证访问来源" });
  }

  const today = new Date().toISOString().split('T')[0];
  const limitKey = `save_score_limit_${clientIP}_${today}`;
  const DAILY_SAVE_LIMIT = 20;
  let requestCount = 0;
  try {
    const storedCount = await env.KV_NAMESPACE.get(limitKey);
    requestCount = storedCount ? parseInt(storedCount) : 0;
  } catch (e) {
    console.error('KV 读取失败：', e);
    return corsJson({ code: -1, msg: "服务临时异常，请稍后再试" });
  }

  if (requestCount >= DAILY_SAVE_LIMIT) {
    return corsJson({
      code: -1,
      msg: `今日修改次数已达上限（${DAILY_SAVE_LIMIT} 次），请明日再试`
    });
  }

  // ========== 原有业务逻辑 ==========
  try {
    const body = await context.request.json();
    const { apiSecret, examId, total, sub1, sub2, sub3, sub4 } = body;

    if (apiSecret !== context.env.API_SECRET) {
      return corsJson({ code: -1, msg: "非法访问" });
    }
    if (!examId) {
      return corsJson({ code: -1, msg: "缺少准考证号" });
    }

    const db = context.env.DB;
    await db.prepare(`
      UPDATE users
      SET total=?, sub1=?, sub2=?, sub3=?, sub4=?
      WHERE examId = ?
    `).bind(total, sub1, sub2, sub3, sub4, examId).run();

    await env.KV_NAMESPACE.put(limitKey, (requestCount + 1).toString(), {
      expirationTtl: 86400
    });

    return corsJson({ code: 1, msg: "保存成功" });
  } catch (e) {
    return corsJson({ code: -1, msg: "保存失败：" + e.message });
  }
}

// 处理跨域预检
export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "https://yzchsi.cc.cd",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    }
  });
};
