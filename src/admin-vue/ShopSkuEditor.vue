<template>
  <div class="shop-sku-editor">
    <p>按维度顺序展示规格；请先维护维度，再添加实际售卖的 SKU。保存前须为每个 SKU 选择完整规格。无 SKU 时沿用商品价格和库存。</p>
    <div v-for="(dimension,index) in schema" :key="index" class="array-entry">
      <div class="array-entry-head"><b>规格维度 {{ index+1 }}</b><el-button type="text" @click="removeDimension(index)">移除维度</el-button></div>
      <el-form-item label="维度名称"><el-input :value="dimension.name" placeholder="例如 表带" @input="name=>setDimension(index,{...dimension,name})"/></el-form-item>
      <el-form-item label="可选值（逗号分隔）"><el-input :value="dimension.options.join('，')" placeholder="金色钢带，银色钢带" @change="text=>setDimension(index,{...dimension,options:text.split(/[,，]/).map(s=>s.trim()).filter(Boolean)})"/></el-form-item>
      <el-button size="mini" :disabled="index===0" @click="moveDimension(index,-1)">上移</el-button><el-button size="mini" :disabled="index===schema.length-1" @click="moveDimension(index,1)">下移</el-button>
    </div>
    <el-button size="small" :disabled="schema.length>=6" @click="$emit('schema',[...schema,{name:'',options:[]}])">添加规格维度</el-button>
    <div v-for="(sku,index) in skus" :key="sku.id" class="array-entry">
      <div class="array-entry-head"><b>SKU {{ index+1 }}</b><el-button type="text" @click="$emit('skus',skus.filter((_,i)=>i!==index))">移除 SKU</el-button></div>
      <small>标识：{{ sku.id }}</small>
      <el-form-item label="规格名称"><el-input :value="sku.name" @input="name=>setSku(index,{name})"/></el-form-item>
      <el-form-item v-for="dimension in schema" :key="dimension.name" :label="dimension.name || '未命名维度'">
        <el-select :value="sku.specs[dimension.name]" @change="value=>setSku(index,{specs:{...sku.specs,[dimension.name]:value}})"><el-option v-for="option in dimension.options" :key="option" :value="option" :label="option"/></el-select>
      </el-form-item>
      <el-form-item label="售价（元）"><el-input-number :value="sku.priceCny" :min="0" :max="1000000" :precision="2" @change="priceCny=>setSku(index,{priceCny})"/></el-form-item>
      <el-form-item label="划线价（元）"><el-input-number :value="sku.originalPriceCny" :min="0" :max="1000000" :precision="2" @change="originalPriceCny=>setSku(index,{originalPriceCny})"/></el-form-item>
      <el-form-item label="库存（件）"><el-input-number :value="sku.stock" :min="0" :max="1000000000" :precision="0" @change="stock=>setSku(index,{stock})"/></el-form-item>
      <el-form-item label="规格图片"><div class="image-editor"><div v-if="sku.image" class="image-preview"><img :src="assetUrl(sku.image)" alt="SKU 图片"/></div><el-upload action="#" :show-file-list="false" :http-request="req=>$emit('upload',req,index)"><el-button size="small">上传规格图片</el-button></el-upload><el-input :value="sku.image" placeholder="可粘贴 HTTPS 图片地址；留空沿用主图" @input="image=>setSku(index,{image})"/></div></el-form-item>
    </div>
    <el-button :disabled="!schema.length||skus.length>=100" @click="addSku">添加 SKU</el-button>
  </div>
</template>
<script>
export default {
  props:{schema:{type:Array,default:()=>[]},skus:{type:Array,default:()=>[]},assetUrl:{type:Function,required:true}},
  methods:{
    setSku(index,patch){this.$emit('skus',this.skus.map((s,i)=>i===index?{...s,...patch}:s))},
    setDimension(index,value){const old=this.schema[index].name;this.$emit('schema',this.schema.map((d,i)=>i===index?value:d));if(old!==value.name)this.$emit('skus',this.skus.map(s=>{const specs={...s.specs};const selected=specs[old];delete specs[old];if(selected)specs[value.name]=selected;return {...s,specs}}))},
    removeDimension(index){const name=this.schema[index].name;this.$emit('schema',this.schema.filter((_,i)=>i!==index));this.$emit('skus',this.skus.map(s=>{const specs={...s.specs};delete specs[name];return {...s,specs}}))},
    moveDimension(index,delta){const schema=[...this.schema];[schema[index],schema[index+delta]]=[schema[index+delta],schema[index]];this.$emit('schema',schema)},
    addSku(){this.$emit('skus',[...this.skus,{id:'sku-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),name:'',specs:{},priceCny:0,originalPriceCny:0,stock:0,image:''}])}
  }
}
</script>
