/* 化工原理刷题导图 · 数据骨架（章节 / 知识点） */
window.CHEM_DATA = {
  chapters: [
    {
      id: 'fluid', name: '流体流动与输送', short: '流体流动', color: '#2f7dd1', kps: [
        { id: 'fluid-static', name: '静力学与压强' },
        { id: 'fluid-props', name: '流体物性与流型' },
        { id: 'fluid-dyn', name: '连续性·伯努利' },
        { id: 'fluid-resist', name: '流动阻力与管路' },
        { id: 'fluid-meter', name: '流量计' },
        { id: 'fluid-pump', name: '离心泵与往复泵' },
        { id: 'fluid-nonhomo', name: '沉降与过滤' }
      ]
    },
    {
      id: 'heat', name: '热量传递', short: '热量传递', color: '#e0663a', kps: [
        { id: 'heat-conduction', name: '导热' },
        { id: 'heat-convection', name: '对流传热' },
        { id: 'heat-hx', name: '换热器与传热系数K' },
        { id: 'heat-lmtd', name: '平均温差' },
        { id: 'heat-radiation', name: '辐射传热' },
        { id: 'heat-evap', name: '蒸发' }
      ]
    },
    {
      id: 'absorption', name: '传质基础与吸收', short: '吸收', color: '#2a9d8f', kps: [
        { id: 'abs-diffusion', name: '分子扩散基础' },
        { id: 'abs-film', name: '双膜理论' },
        { id: 'abs-henry', name: '亨利定律与相平衡' },
        { id: 'abs-rate', name: '传质速率与膜控制' },
        { id: 'abs-opline', name: '物料衡算与操作线' },
        { id: 'abs-minl', name: '最小液气比' },
        { id: 'abs-height', name: '吸收设备与填料层' }
      ]
    },
    {
      id: 'distill', name: '精馏', short: '精馏', color: '#8e5cc7', kps: [
        { id: 'dis-vle', name: '汽液平衡与相对挥发度' },
        { id: 'dis-flow', name: '精馏流程与恒摩尔流' },
        { id: 'dis-balance', name: '物料衡算与回收率' },
        { id: 'dis-opline', name: '操作线方程' },
        { id: 'dis-feed', name: '进料热状况与q线' },
        { id: 'dis-stages', name: '理论板数' },
        { id: 'dis-reflux', name: '回流比' },
        { id: 'dis-column', name: '板式塔操作' }
      ]
    },
    {
      id: 'drying', name: '干燥', short: '干燥', color: '#c08a1e', kps: [
        { id: 'dry-air', name: '湿空气性质' },
        { id: 'dry-moisture', name: '湿物料水分' },
        { id: 'dry-rate', name: '干燥速率与阶段' },
        { id: 'dry-calc', name: '干燥过程计算' }
      ]
    },
    {
      id: 'reaction', name: '化学反应工程', short: '反应工程', color: '#c94f63', kps: [
        { id: 'rxn-basic', name: '基本概念' },
        { id: 'rxn-br', name: '间歇釜 BR' },
        { id: 'rxn-pfr', name: '平推流 PFR' },
        { id: 'rxn-cstr', name: '全混流 CSTR' },
        { id: 'rxn-series', name: '多釜串联与选型' },
        { id: 'rxn-rtd', name: '停留时间分布' }
      ]
    }
  ],
  questions: [],
  /* 给每道题分配稳定 id（按题干文本哈希），并补全默认字段 */
  addQuestions: function (list) {
    var self = this;
    function hash(str) {
      var h = 5381;
      for (var i = 0; i < str.length; i++) {
        h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
      }
      return h.toString(36);
    }
    list.forEach(function (q) {
      q.chapter = q.chapter || 'fluid';
      q.id = q.id || ('q' + hash(q.q));
      q.source = q.source || '题库';
      if (q.type === 'tf' && !q.options) q.options = ['正确', '错误'];
      self.questions.push(q);
    });
  }
};
