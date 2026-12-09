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

  // ========== IP 限流防护 ==========
  const clientIP = request.headers.get('CF-Connecting-IP');
  if (!clientIP) {
    return corsJson({ code: -1, msg: "无法验证访问来源" });
  }
  const today = new Date().toISOString().split('T')[0];
  const limitKey = `query_user_limit_${clientIP}_${today}`;
  const DAILY_QUERY_LIMIT = 100;
  let requestCount = 0;
  try {
    const storedCount = await env.KV_NAMESPACE.get(limitKey);
    requestCount = storedCount ? parseInt(storedCount) : 0;
  } catch (e) {
    console.error('KV 读取失败：', e);
    return corsJson({ code: -1, msg: "服务临时异常，请稍后再试" });
  }
  if (requestCount >= DAILY_QUERY_LIMIT) {
    return corsJson({
      code: -1,
      msg: `今日查询次数已达上限（${DAILY_QUERY_LIMIT} 次），请明日再试`
    });
  }

  // ========== 业务逻辑 ==========
  try {
    const body = await context.request.json();
    const { apiSecret, name, idCard, examId } = body;

    if (apiSecret !== context.env.API_SECRET) {
      return corsJson({ code: -1, msg: "非法访问" });
    }
    if (!name || !idCard || !examId) {
      return corsJson({ code: -1, msg: "信息不能为空" });
    }

    const db = context.env.DB;
    const { results } = await db.prepare(`
      SELECT * FROM users WHERE name = ? AND idCard = ? AND examId = ?
    `).bind(name, idCard, examId).all();

    if (results.length === 0) {
      return corsJson({ code: 0, msg: "用户不存在" });
    }

    await env.KV_NAMESPACE.put(limitKey, (requestCount + 1).toString(), {
      expirationTtl: 86400
    });

    const u = results[0];
    return corsJson({
      code: 1,
      data: {
        name: u.name,
        idCard: u.idCard,
        idNumber: u.idNumber,
        examId: u.examId,
        total: u.total,
        sub1: u.sub1,
        sub2: u.sub2,
        sub3: u.sub3,
        sub4: u.sub4,
        editable: u.editable === 1,
        unitDesc: u.unitDesc,
        remark: u.remark,
        serialNumber: u.serialNumber || "133910161549592044319"
      }
    });
  } catch (e) {
    return corsJson({ code: -1, msg: "错误：" + e.message });
  }
}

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
