export function Footer() {
  return (
    <footer className="flex max-md:hidden min-h-[200px] flex-col w-full max-lg:pt-10 lg:pt-[120px] pb-6 max-lg:px-6 lg:px-20 max-lg:pb-20">
      <div className="flex justify-between lg:border-b max-lg:flex-col-reverse lg:border-white/[0.08] lg:py-20">
        {/* Logo and Description */}
        <div className="max-w-[470px] max-lg:mt-20">
          <img src="/ai.v2.png" alt="Rax Logo" className="h-8" />
          <p className="max-lg:mt-4 lg:mt-6 text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] whitespace-pre-line">
            The AI-powered development platform that transforms your ideas into reality.
            From concept to deployment, build full-stack applications in minutes, not months.
          </p>
        </div>

        {/* Navigation Columns */}
        <div className="flex flex-wrap gap-y-10 max-lg:gap-x-20 lg:gap-x-16">
          <div>
            <h3 className="text-white font-sans text-[16px] font-medium leading-6 mb-2">Product</h3>
            <ul className="space-y-2">
              <li>
                <a href="/pricing" className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200">
                  Pricing
                </a>
              </li>
              <li className="relative group">
                <span className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200 cursor-pointer">
                  Components
                </span>
                <div className="absolute left-0 bottom-full mb-1 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
                  Coming Soon
                </div>
              </li>
              <li className="relative group">
                <span className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200 cursor-pointer">
                  Community
                </span>
                <div className="absolute left-0 bottom-full mb-1 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
                  Coming Soon
                </div>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-sans text-[16px] font-medium leading-6 mb-2">Resources</h3>
            <ul className="space-y-2">
              <li>
                <a href="/documentation" className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200">
                  Documentation
                </a>
              </li>
              <li className="relative group">
                <span className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200 cursor-pointer">
                  Tutorials
                </span>
                <div className="absolute left-0 bottom-full mb-1 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
                  Coming Soon
                </div>
              </li>
              <li className="relative group">
                <span className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200 cursor-pointer">
                  Blog
                </span>
                <div className="absolute left-0 bottom-full mb-1 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
                  Coming Soon
                </div>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-sans text-[16px] font-medium leading-6 mb-2">Company</h3>
            <ul className="space-y-2">
              <li>
                <a href="/terms-of-service" className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200">
                  Terms of Service
                </a>
              </li>
              <li>
                <a href="/privacy-policy" className="text-white opacity-50 font-sans text-[15px] font-medium leading-[24px] hover:opacity-100 transition-colors duration-200">
                  Privacy Policy
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Section */}
      <div className="relative flex flex-col justify-center w-full mx-auto max-lg:pt-10 lg:pt-6 lg:flex-row">
        <div className="flex flex-col max-lg:flex-col-reverse">
          {/* Copyright */}
          <div className="flex gap-2 max-lg:mt-10 lg:absolute lg:left-0">
            <p className="text-white/40 font-mono text-center text-[12px] font-normal leading-5 tracking-[1.2px] uppercase">
              &copy; {new Date().getFullYear()} Rax
            </p>
            <span className="text-white/20 mx-1">•</span>
            <p className="text-white/40 font-mono text-center text-[12px] font-normal leading-5 tracking-[1.2px] uppercase">
              All rights reserved
            </p>
          </div>

          {/* Center Text */}
          <div className="text-center max-lg:ml-0 lg:mx-auto">
            <div className="text-white/40 font-mono text-left lg:text-center text-[12px] font-normal leading-5 tracking-[1.2px] uppercase">
              Turning everyone into builders
              <br />
              Create apps with plain english
            </div>
          </div>

        </div>

        {/* Social Links */}
        <div className="flex gap-4 max-lg:mx-auto max-lg:mb-5 max-lg:hidden lg:absolute lg:right-0">
          <div className="relative group">
            <div
              className="object-contain cursor-pointer w-7 h-7 text-white/40 hover:text-white transition-colors duration-200"
              aria-label="X (Twitter)"
            >
              <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
                <mask id="mask0_x_social" maskUnits="userSpaceOnUse" x="6" y="7" width="17" height="15">
                  <path d="M22.2802 7.24146H6.22852V21.6035H22.2802V7.24146Z" fill="white"/>
                </mask>
                <g mask="url(#mask0_x_social)">
                  <path d="M18.8636 7.24146H21.3133L15.9626 13.3373L22.2802 21.6035H17.3165L13.4485 16.5928L9.0005 21.6035H6.55083L12.2882 15.0928L6.22852 7.24146H11.3212L14.8345 11.8373L18.8636 7.24146ZM17.9933 20.1354H19.3471L10.5799 8.61383H9.09719L17.9933 20.1354Z" fill="currentColor"/>
                </g>
              </svg>
            </div>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
              Coming Soon
            </div>
          </div>
          <div className="relative group">
            <div
              className="object-contain cursor-pointer w-7 h-7 text-white/40 hover:text-white transition-colors duration-200"
              aria-label="YouTube"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
                <mask id="mask0_youtube" maskUnits="userSpaceOnUse" x="4" y="7" width="20" height="14">
                  <path d="M23.4631 7.21118H4.53906V20.4982H23.4631V7.21118Z" fill="white"/>
                </mask>
                <g mask="url(#mask0_youtube)">
                  <path fillRule="evenodd" clipRule="evenodd" d="M21.5982 9.67754L21.5985 9.6785C21.7502 10.2462 21.8453 11.2415 21.895 12.2039C21.9186 12.6623 21.9305 13.078 21.9365 13.379C21.9395 13.5293 21.9409 13.6502 21.9416 13.7325C21.942 13.7737 21.9422 13.8053 21.9423 13.8261L21.9424 13.849V13.854V13.8605L21.9423 13.8833C21.9422 13.9041 21.942 13.9357 21.9416 13.9769C21.9409 14.0593 21.9395 14.1801 21.9365 14.3304C21.9305 14.6314 21.9186 15.0471 21.895 15.5055C21.8453 16.4679 21.7502 17.4632 21.5985 18.0311C21.5205 18.3238 21.2879 18.5559 21.0006 18.6329C20.7901 18.6894 20.2799 18.7576 19.5058 18.8143C18.7746 18.8678 17.9209 18.9042 17.0991 18.9286C16.2797 18.9531 15.504 18.9653 14.9325 18.9714C14.6469 18.9745 14.4131 18.976 14.2511 18.9768C14.1701 18.9772 14.107 18.9774 14.0645 18.9775H13.9376C13.8951 18.9774 13.8321 18.9772 13.751 18.9768C13.589 18.976 13.3552 18.9745 13.0697 18.9714C12.4981 18.9653 11.7224 18.9531 10.9031 18.9286C10.0812 18.9042 9.22757 18.8678 8.49636 18.8143C7.7223 18.7576 7.21272 18.6897 7.00223 18.6331C6.71493 18.556 6.48189 18.3246 6.40392 18.032C6.25224 17.4641 6.15685 16.4679 6.10716 15.5056C6.08348 15.0471 6.07158 14.6314 6.06563 14.3304C6.06267 14.1801 6.06119 14.0593 6.06047 13.9769C6.0601 13.9357 6.05993 13.9041 6.05983 13.8833L6.05976 13.8605L6.05975 13.8554L6.05976 13.849L6.05983 13.8261C6.05993 13.8053 6.0601 13.7737 6.06047 13.7325C6.06119 13.6502 6.06267 13.5293 6.06563 13.379C6.07158 13.078 6.08348 12.6623 6.10716 12.2039C6.15685 11.2415 6.252 10.2462 6.40367 9.6785L6.40393 9.67754C6.48192 9.38478 6.71423 9.15366 7.00134 9.07669L7.00231 9.07643C7.21277 9.01986 7.72232 8.95181 8.49639 8.89517C9.22759 8.84166 10.0812 8.80527 10.9031 8.78077C11.7224 8.75636 12.4981 8.74411 13.0697 8.73798C13.3552 8.73492 13.589 8.73339 13.751 8.73262C13.8321 8.73225 13.8951 8.73205 13.9376 8.73196H14.0645C14.107 8.73205 14.1701 8.73225 14.2511 8.73262C14.4131 8.73339 14.6469 8.73492 14.9325 8.73798C15.504 8.74411 16.2797 8.75636 17.0991 8.78077C17.9209 8.80527 18.7745 8.84166 19.5057 8.89517C20.2798 8.95181 20.7894 9.01986 20.9998 9.07643L21.0008 9.0767C21.2879 9.15365 21.5202 9.38471 21.5982 9.67754ZM14.0011 7.21118C14.0011 7.21118 8.08337 7.21118 6.60758 7.60786C5.79338 7.82614 5.15211 8.46927 4.9345 9.286C4.53906 10.7663 4.53906 13.8548 4.53906 13.8548C4.53906 13.8548 4.53906 16.9432 4.9345 18.4235C5.15211 19.2401 5.79338 19.8832 6.60758 20.1016C8.08337 20.4983 14.0011 20.4983 14.0011 20.4983C14.0011 20.4983 19.9188 20.4983 21.3946 20.1016C22.2088 19.8832 22.85 19.2401 23.0676 18.4235C23.4631 16.9432 23.4631 13.8548 23.4631 13.8548C23.4631 13.8548 23.4631 10.7663 23.0676 9.286C22.85 8.46927 22.2088 7.82614 21.3946 7.60786C19.9188 7.21118 14.0011 7.21118 14.0011 7.21118Z" fill="currentColor"/>
                  <path d="M12.0664 16.6548L17.0125 13.8509L12.0664 11.0466V16.6548Z" fill="currentColor"/>
                </g>
              </svg>
            </div>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
              Coming Soon
            </div>
          </div>
          <div className="relative group">
            <div
              className="object-contain cursor-pointer w-7 h-7 text-white/40 hover:text-white transition-colors duration-200"
              aria-label="Instagram"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
                <path d="M14.005 5.55176C11.7092 5.55176 11.4211 5.56179 10.5194 5.60279C9.61939 5.64397 9.0051 5.78635 8.46759 5.99525C7.9116 6.21099 7.43996 6.49961 6.97009 6.96931C6.49987 7.43884 6.21103 7.91012 5.99442 8.46553C5.78483 9.00282 5.64218 9.61682 5.60167 10.5158C5.56134 11.4168 5.55078 11.7049 5.55078 13.999C5.55078 16.2931 5.561 16.5802 5.60185 17.4812C5.64324 18.3805 5.78572 18.9944 5.99458 19.5314C6.21068 20.087 6.49951 20.5583 6.96956 21.0278C7.43927 21.4977 7.91089 21.787 8.46654 22.0028C9.00439 22.2117 9.61886 22.3541 10.5186 22.3952C11.4203 22.4362 11.7083 22.4463 14.0039 22.4463C16.2999 22.4463 16.5872 22.4362 17.4889 22.3952C18.3888 22.3541 19.0039 22.2117 19.5418 22.0027C20.0975 21.787 20.5685 21.4977 21.0382 21.0278C21.5084 20.5583 21.7972 20.087 22.0139 19.5316C22.2216 18.9944 22.3643 18.3803 22.4065 17.4814C22.4471 16.5804 22.4576 16.2931 22.4576 13.999C22.4576 11.7049 22.4471 11.417 22.4065 10.516C22.3643 9.61664 22.2216 9.00282 22.0139 8.46571C21.7972 7.91012 21.5084 7.43883 21.0382 6.96931C20.5679 6.49943 20.0977 6.21082 19.5412 5.99524C19.0022 5.78635 18.3877 5.64397 17.4877 5.60279C16.586 5.56179 16.2989 5.55176 14.0024 5.55176H14.005ZM13.2467 7.07402C13.4717 7.07367 13.7229 7.07402 14.005 7.07402C16.2621 7.07402 16.5296 7.08212 17.4209 7.1226C18.2452 7.16026 18.6925 7.29787 18.9904 7.4135C19.385 7.5666 19.6662 7.74962 19.9619 8.04527C20.2578 8.34093 20.4409 8.62251 20.5946 9.01671C20.7102 9.31412 20.8481 9.76112 20.8857 10.5847C20.9261 11.4752 20.935 11.7428 20.935 13.997C20.935 16.2514 20.9261 16.519 20.8857 17.4094C20.8479 18.2331 20.7102 18.68 20.5946 18.9775C20.4413 19.3716 20.2578 19.6524 19.9619 19.9478C19.666 20.2435 19.3851 20.4265 18.9904 20.5796C18.6929 20.6957 18.2452 20.833 17.4209 20.8707C16.5298 20.9111 16.2621 20.9199 14.005 20.9199C11.7477 20.9199 11.4803 20.9111 10.5891 20.8707C9.76483 20.8326 9.31753 20.695 9.01936 20.5795C8.62486 20.4263 8.34308 20.2433 8.04721 19.9476C7.75134 19.652 7.56818 19.3711 7.41461 18.9767C7.2989 18.6793 7.16099 18.2323 7.12349 17.4087C7.08298 16.5182 7.07488 16.2508 7.07488 13.9949C7.07488 11.7392 7.08298 11.4731 7.12349 10.5826C7.16118 9.759 7.2989 9.31201 7.41461 9.01425C7.56782 8.62005 7.75134 8.33847 8.04721 8.04282C8.34308 7.74716 8.62486 7.56414 9.01936 7.41069C9.31735 7.29453 9.76483 7.15727 10.5891 7.11942C11.3689 7.08423 11.6711 7.07367 13.2467 7.07191V7.07402ZM18.5174 8.47662C17.9573 8.47662 17.503 8.93013 17.503 9.48993C17.503 10.0495 17.9573 10.5036 18.5174 10.5036C19.0774 10.5036 19.5318 10.0495 19.5318 9.48993C19.5318 8.93031 19.0774 8.47662 18.5174 8.47662ZM14.005 9.661C11.6075 9.661 9.66374 11.6033 9.66374 13.999C9.66374 16.3947 11.6075 18.3362 14.005 18.3362C16.4025 18.3362 18.3456 16.3947 18.3456 13.999C18.3456 11.6033 16.4025 9.661 14.005 9.661ZM14.005 11.1832C15.5611 11.1832 16.8229 12.4438 16.8229 13.999C16.8229 15.554 15.5611 16.8147 14.005 16.8147C12.4487 16.8147 11.1871 15.554 11.1871 13.999C11.1871 12.4438 12.4487 11.1832 14.005 11.1832Z" fill="currentColor"/>
              </svg>
            </div>
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 text-white/60 text-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap">
              Coming Soon
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
