#define main original_main
#include "coder.cpp"
#undef main
int main(int argc, char **argv){
 if(argc!=4)return 1;
 Engine e(argv[1],argv[2]);
 const int mode=std::stoi(argv[3]);
 if(mode<0||mode>2)return 2;
 std::string prompt;
 while(std::getline(std::cin,prompt))
   std::cout<<e.run(prompt,nullptr,"",mode)<<"\n===END===\n"<<std::flush;
}
