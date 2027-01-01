/* v80 — حذف العميل على خطوتين · شكل الصنف في الخطة · تعديل بيانات العميل · Enter ينقّل */
(function () {
  if (window.__v80) return; window.__v80 = 1;
  var LINES = {}, loadedAt = 0, loading = null;

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function fmt2(v) { try { return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); } catch (e) { return String(v); } }
  function lineOf(id) { return LINES[String(id || '')] || null; }
  function err(m) { if (typeof window.sheetErr === 'function') window.sheetErr('mpeErr', m); else window.alert(m); }

  function refresh(force) {
    var now = Date.now();
    if (!force && loadedAt && (now - loadedAt) < 15000) return Promise.resolve();
    if (loading) return loading;
    loading = window.many('mt_plan_lines', { limit: 1000, select: 'legacy_id,label_ar,qty_unit,units_per_box' })
      .then(function (rows) {
        LINES = {};
        (rows || []).forEach(function (r) { if (r && r.legacy_id) LINES[String(r.legacy_id)] = r; });
        loadedAt = Date.now();
      }).catch(function () {}).then(function () { loading = null; });
    return loading;
  }

  function qtyTxt(id, boxes) {
    var v = num(boxes); if (v === null) return '';
    var L = lineOf(id);
    if (!L || !L.qty_unit || L.qty_unit === 'box') return fmt2(v) + ' علبة';
    if (L.qty_unit === 'strip') {
      var upb = num(L.units_per_box);
      return (upb && upb > 0) ? (fmt2(Math.round(v * upb * 100) / 100) + ' شريط') : (fmt2(v) + ' علبة');
    }
    return fmt2(Math.round(v * 100) / 100) + ' جزء علبة';
  }

  /* Enter ينقّل للحقل اللي بعده — مش بيحفظ ومش بيعمل submit */
  function enterNav(scope) {
    if (!scope) return;
    var fields = [].slice.call(scope.querySelectorAll('input,select,textarea')).filter(function (f) {
      return !f.disabled && !f.readOnly && f.type !== 'hidden';
    });
    fields.forEach(function (f, i) {
      f.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' && ev.keyCode !== 13) return;
        ev.preventDefault(); ev.stopPropagation();
        var nx = fields[i + 1];
        if (nx) { nx.focus(); try { if (nx.select) nx.select(); } catch (e) {} }
      });
    });
  }

  /* ---- قايمة العلاج الشهري: الاسم والوحدة ---- */
  var _bindMonthly = window.bindMonthly;
  if (typeof _bindMonthly === 'function') {
    window.bindMonthly = function () {
      var r = _bindMonthly.apply(this, arguments);
      refresh(false).then(function () {
        var rows = (window.S && window.S.ui && window.S.ui.mtPlans) || [];
        document.querySelectorAll('[data-mtpl]').forEach(function (el) {
          var id = el.getAttribute('data-mtpl') || '';
          var L = lineOf(id); if (!L) return;
          var b = el.querySelector('.rt b');
          if (b && L.label_ar) b.textContent = L.label_ar;
          var s = el.querySelector('.rt .w2');
          var row = null;
          for (var i = 0; i < rows.length; i++) { if (String(rows[i].legacy_id || rows[i].id) === id) { row = rows[i]; break; } }
          if (!s || !row || !L.qty_unit || L.qty_unit === 'box') return;
          var parts = [];
          try { if (row.times && row.times.length) parts.push(window.mtTimes(row.times).join(' / ')); } catch (e) {}
          var d = num(row.dose_per_time);
          if (d !== null) parts.push('جرعة ' + fmt2(d));
          var rem = num(row.remaining), rec = num(row.qty_received);
          if (rem !== null) parts.push('باقي ' + qtyTxt(id, rem) + (rec !== null && rec !== rem ? ' من ' + qtyTxt(id, rec) : ''));
          if (row.treatment_type) parts.push(row.treatment_type);
          if (parts.length) s.textContent = parts.join(' · ');
        });
      });
      return r;
    };
  }

  /* ---- شيت العميل: تعديل الاسم والتليفون + حذف ---- */
  var _mtPatientEdit = window.mtPatientEdit;
  if (typeof _mtPatientEdit === 'function') {
    window.mtPatientEdit = function (pat) {
      var r = _mtPatientEdit.apply(this, arguments);
      try { enhancePatient(pat); } catch (e) {}
      return r;
    };
  }

  function enhancePatient(pat) {
    var wrap = document.getElementById('mpeWrap'); if (!wrap) return;
    if (wrap.getAttribute('data-v80')) return; wrap.setAttribute('data-v80', '1');
    var ph = String((pat && pat.phone) || '');
    var can = (typeof window.canEdit !== 'function') || window.canEdit('monthly');

    /* التليفون: من نص ثابت لحقل قابل للتعديل */
    var flds = wrap.querySelectorAll('.fld');
    var phoneBox = null;
    for (var i = 0; i < flds.length; i++) { if (/التليفون/.test(flds[i].textContent)) { phoneBox = flds[i]; break; } }
    if (phoneBox) {
      var v = phoneBox.querySelector('.v');
      if (v) {
        var inp = document.createElement('input');
        inp.id = 'mpePhone'; inp.type = 'tel'; inp.dir = 'ltr'; inp.maxLength = 20;
        inp.value = ph; inp.style.textAlign = 'left';
        if (!can) inp.disabled = true;
        v.parentNode.replaceChild(inp, v);
      }
      var hint = phoneBox.nextElementSibling;
      if (hint && /مش بيتغيّر من هنا/.test(hint.textContent || '')) {
        hint.textContent = 'تقدر تعدّل الرقم — لو العميل عنده خطط علاج، الرقم بيتغيّر من شيت العلاج الشهري.';
      }
    }

    if (!can) return;
    var goB = document.getElementById('mpeGo');
    if (goB) {
      goB.innerHTML = goB.innerHTML.replace('حفظ الاسم', 'حفظ التعديل');
      goB.onclick = function () {
        if (typeof window.sheetErr === 'function') window.sheetErr('mpeErr', '');
        var nmEl = document.getElementById('mpeName'), phEl = document.getElementById('mpePhone');
        var nm = String((nmEl || {}).value || '').trim();
        var np = String((phEl || {}).value || '').replace(/[^0-9]/g, '');
        if (!nm) return err('اكتب اسم العميل');
        if (np && np.length < 8) return err('رقم التليفون مش صحيح');
        if (nm === String((pat && pat.name) || '').trim() && (!np || np === ph.replace(/[^0-9]/g, ''))) {
          var x0 = document.getElementById('mpeWrap'); if (x0) x0.remove();
          return window.toast('مفيش تغيير');
        }
        goB.classList.add('busy'); goB.textContent = 'بيتحفظ…';
        window.rpcJ('mt_patient_update', { p_phone: ph, p_new_phone: (np || null), p_name: nm })
          .then(function (res) {
            if (res && res.ok === false) throw { code: res.code, message: res.message };
            var old = ph; var nowPh = (res && res.phone) || np || ph;
            try { window.MTO.set('p:' + old, { name: nm }); if (nowPh !== old) window.MTO.set('p:' + nowPh, { name: nm }); } catch (e) {}
            var x = document.getElementById('mpeWrap'); if (x) x.remove();
            window.toast('اتحفظ');
            if (window.S && window.S.screen === 'monthly') window.go('monthly');
          })
          .catch(function (e) {
            goB.classList.remove('busy'); goB.textContent = 'حفظ التعديل';
            var m = (e && (e.message || (e.data && e.data.message) || e.code)) || 'مقدرناش نحفظ';
            err(m);
          });
      };
    }

    /* حذف العميل */
    var sheet = wrap.querySelector('.sheet');
    if (sheet && !document.getElementById('mpeDel')) {
      var btn = document.createElement('div');
      btn.className = 'btn danger'; btn.id = 'mpeDel';
      btn.style.marginTop = '9px'; btn.textContent = 'حذف العميل';
      var closeBtn = sheet.querySelector('.btn.cream[data-mtx]');
      if (closeBtn) sheet.insertBefore(btn, closeBtn); else sheet.appendChild(btn);
      btn.onclick = function () { askDelete(ph, btn); };
    }
    enterNav(wrap);
  }

  function askDelete(ph, btn) {
    if (typeof window.sheetErr === 'function') window.sheetErr('mpeErr', '');
    btn.classList.add('busy'); btn.textContent = 'بيتحقق…';
    var done = function () { btn.classList.remove('busy'); btn.textContent = 'حذف العميل'; };
    window.rpcJ('mt_customer_delete_probe', { p_phone: ph }).then(function (p) { done(); step2(p, ph); })
      .catch(function (e) {
        done();
        var p = (e && e.data) ? e.data : null;
        if (p && p.id) return step2(p, ph);
        err((e && (e.data && e.data.message || e.message || e.code)) || 'مقدرناش نتحقق من العميل');
      });
  }

  function step2(p, ph) {
    if (!p) return err('مقدرناش نتحقق من العميل');
    if (p.code === 'not_found') return err(p.message || 'العميل مش موجود');
    if (p.code === 'customer_has_sales') return err(p.message || 'عليه فواتير بيع');
    if (p.code === 'customer_has_balance') return err(p.message || 'عليه رصيد — لازم يتصفّر الأول');
    var ask = p.needs_confirm ? ('العميل عنده ' + fmt2(p.plans) + ' خطة — تأرشفهم وتحذف؟') : 'هيتحذف نهائيًا. متأكد؟';
    var sub = ((p.name || '') ? p.name + ' · ' : '') + (p.phone || ph);
    window.confirmAsk('حذف العميل', sub + ' — ' + ask, 'أيوه، احذف', true, function () {
      window.rpcJ('mt_customer_delete_confirmed', { p_id: p.id }).then(function (r) {
        var x = document.getElementById('mpeWrap'); if (x) x.remove();
        window.toast('اتحذف' + (r && r.archived ? ' — اتعمل أرشيف لـ ' + fmt2(r.archived) + ' خطة' : ''));
        if (window.S && window.S.screen === 'monthly') window.go('monthly');
      }).catch(function (e) { err((e && (e.data && e.data.message || e.message || e.code)) || 'مقدرناش نحذف'); });
    });
  }

  /* ---- عميل جديد: Enter ينقّل ---- */
  var _mtPatientSheet = window.mtPatientSheet;
  if (typeof _mtPatientSheet === 'function') {
    window.mtPatientSheet = function () {
      var r = _mtPatientSheet.apply(this, arguments);
      try { enterNav(document.getElementById('mtpWrap')); } catch (e) {}
      return r;
    };
  }

  /* ---- شيت الصنف: شكل الصنف في الخطة ---- */
  var _mtPlanSheet = window.mtPlanSheet;
  if (typeof _mtPlanSheet === 'function') {
    window.mtPlanSheet = function (plan, pat) {
      var r = _mtPlanSheet.apply(this, arguments);
      try { addLine(plan); } catch (e) {}
      return r;
    };
  }

  function addLine(plan) {
    var wrap = document.getElementById('mtWrap'); if (!wrap) return;
    if (document.getElementById('mtpLineGo')) return;
    if (typeof window.canEdit === 'function' && !window.canEdit('monthly')) return;
    var pid = String((plan && (plan.legacy_id || plan.id)) || '');
    if (!pid) return;
    var L = lineOf(pid) || {};
    var unit = L.qty_unit || 'box';
    var terr = document.getElementById('mtErr');
    if (!terr) return;
    var box = document.createElement('div');
    box.innerHTML =
      '<div class="lbl2" style="margin-top:14px">شكل الصنف في الخطة</div>' +
      '<div class="fld"><span>الاسم اللي يظهر</span><input id="mtpLabel" type="text" maxlength="80" value="' + String(L.label_ar || '').replace(/"/g, '&quot;') + '" placeholder="' + String((plan && plan.item_name) || '').replace(/"/g, '&quot;') + '"></div>' +
      '<div class="lbl2" style="margin-top:10px">الوحدة</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:7px;margin-top:7px">' +
        '<div class="chip' + (unit === 'box' ? ' on' : '') + '" data-v80u="box" style="justify-content:center">علبة</div>' +
        '<div class="chip' + (unit === 'strip' ? ' on' : '') + '" data-v80u="strip" style="justify-content:center">شريط</div>' +
        '<div class="chip' + (unit === 'part' ? ' on' : '') + '" data-v80u="part" style="justify-content:center">جزء علبة</div>' +
      '</div>' +
      '<div class="fld" style="margin-top:10px"><span>شرايط في العلبة</span><input id="mtpUpb" type="number" inputmode="numeric" dir="ltr" style="text-align:left" min="1" step="1" value="' + (L.units_per_box || '') + '" placeholder="—"></div>' +
      '<div class="hint" style="margin-top:7px">الوحدة بتغيّر العرض والحساب في التطبيق بس — الكمية الأساسية والشيت بيفضلوا بالعلبة.</div>' +
      '<div class="okbtn" id="mtpLineGo" style="margin-top:9px">حفظ الشكل</div>';
    terr.parentNode.insertBefore(box, terr);
    box.querySelectorAll('[data-v80u]').forEach(function (el) {
      el.onclick = function () {
        box.querySelectorAll('[data-v80u]').forEach(function (o) { o.classList.remove('on'); });
        el.classList.add('on'); unit = el.getAttribute('data-v80u') || 'box';
      };
    });
    var goB = document.getElementById('mtpLineGo');
    goB.onclick = function () {
      if (typeof window.sheetErr === 'function') window.sheetErr('mtErr', '');
      var lbl = String((document.getElementById('mtpLabel') || {}).value || '').trim();
      var upb = num((document.getElementById('mtpUpb') || {}).value);
      if (unit === 'strip' && (!upb || upb <= 0)) { if (typeof window.sheetErr === 'function') window.sheetErr('mtErr', 'اكتب عدد الشرايط في العلبة'); return; }
      goB.classList.add('busy'); goB.textContent = 'بيتحفظ…';
      window.rpcJ('mt_plan_line_save', { p_legacy_id: pid, p_label: lbl, p_unit: unit, p_units_per_box: (unit === 'strip' ? upb : null) })
        .then(function (res) {
          if (res && res.ok === false) throw new Error(res.message || res.code || 'save_failed');
          LINES[pid] = res || { legacy_id: pid, label_ar: lbl, qty_unit: unit, units_per_box: upb };
          loadedAt = Date.now();
          goB.classList.remove('busy'); goB.textContent = 'اتحفظ';
          var x = document.getElementById('mtWrap'); if (x) x.remove();
          window.toast('الشكل اتحفظ');
          if (window.S && window.S.screen === 'monthly') window.go('monthly');
        })
        .catch(function (e) {
          goB.classList.remove('busy'); goB.textContent = 'حفظ الشكل';
          var m = (e && (e.data && e.data.message || e.message || e.code)) || 'مقدرناش نحفظ';
          if (typeof window.sheetErr === 'function') window.sheetErr('mtErr', m); else window.alert(m);
        });
    };
  }

  refresh(true);
})();
