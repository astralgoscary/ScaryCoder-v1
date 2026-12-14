#define main previous_main
#include "coder.cpp"
#undef main
int main(int argc,char**argv){
 if(argc!=3)return 1;
 Engine e(argv[1],argv[2]);string prompt;
 while(getline(cin,prompt))cout<<e.run(prompt)<<"\n===END===\n"<<flush;
}
