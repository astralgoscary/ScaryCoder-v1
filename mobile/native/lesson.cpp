#define main old_main
#include "coder.cpp"
#undef main
int main(int argc,char** argv){
 Engine e(argv[1],"");
 ofstream f(argv[2],ios::binary);
 f.write((char*)&e.dim,4);
 int idx=argc>3?atoi(argv[3]):0;
 for(string line;getline(cin,line);idx++){
  size_t p=line.find('\t');
  auto ids=e.prompt(line.substr(p+1));
  int first=ids.size()-1;
  string ans=line.substr(0,p);for(size_t off;(off=ans.find("\\n"))!=string::npos;)ans.replace(off,2,"\n");auto response=e.encode(ans);
  ids.insert(ids.end(),response.begin(),response.end());
  if(ids.size()>256)throw runtime_error("too long");
  llama_kv_self_clear(e.ctx);
  llama_set_embeddings(e.ctx,true);
  auto batch=llama_batch_get_one(ids.data(),ids.size());
  vector<int8_t> flags(ids.size(),1);batch.logits=flags.data();
  if(llama_decode(e.ctx,batch))return 2;
  for(int j=first;j<(int)ids.size();j++){
   int id=j+1<(int)ids.size()?ids[j+1]:llama_vocab_eot(e.vocab);
   float* x=llama_get_embeddings_ith(e.ctx,j);
   float* z=llama_get_logits_ith(e.ctx,j);
   if(id<0||!x||!z)continue;
   float m=*max_element(z,z+e.n);
   double total=0;for(int k=0;k<e.n;k++)total+=expf(z[k]-m);
   float lse=m+log(total);
   f.write((char*)&idx,4);f.write((char*)&id,4);
   f.write((char*)x,4*e.dim);f.write((char*)&lse,4);
   vector<pair<float,int>> order;
   for(int k=0;k<e.n;k++)order.emplace_back(z[k],k);
   partial_sort(order.begin(),order.begin()+24,order.end(),greater<pair<float,int>>());
   for(int k=0;k<24;k++){
    f.write((char*)&order[k].second,4);f.write((char*)&order[k].first,4);
   }
   f.write((char*)(z+id),4);
  }
  cerr<<"lesson "<<idx<<endl;
  f.flush();
 }
}
