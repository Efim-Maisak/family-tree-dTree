import { initApp } from "../script.js";
import { pb } from "../../services/pocketbase-service.js";
import { showMainContent } from "../../utils/showMainContent.js";
import { letterOnShield } from "../../config/apiConfig.js";
import addLogoutListener from "./logout.js";


const validateEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(email).toLowerCase());
};

const validatePassword = (password) => {
    return password.length >= 8;
};

const toRegistationBtn = document.querySelector(".to-register");

const switchForms = () => {
    const loginForm = document.getElementById("loginForm");
    const registrationContainer = document.getElementById("registrationContainer");

    toRegistationBtn.addEventListener("click", () => {
        const isLoginVisible = !loginForm.classList.contains("hide");

        loginForm.classList.toggle("hide", isLoginVisible);
        loginForm.classList.toggle("show", !isLoginVisible);

        registrationContainer.classList.toggle("hide", !isLoginVisible);
        registrationContainer.classList.toggle("show", isLoginVisible);

        toRegistationBtn.textContent = isLoginVisible
            ? "Войти в приложение"
            : "Зарегистрироваться";
    });
};

const login = () => {

    const appIcon =document.querySelector(".app-icon");
    const loginForm = document.getElementById("loginForm");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const emailError = document.getElementById("emailError");
    const passwordError = document.getElementById("passwordError");
    const loginButton = document.getElementById("loginButton");
    const loginStatus = document.getElementById("loginStatus");
    const togglePassword = document.getElementById("togglePassword");
    const userInfoSpan = document.querySelector(".header-user-text");


    const createShieldIcon = (letter) => {
    return `
        <svg width="72" height="72" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <!-- Форма щита -->
            <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" fill="#2196F3"/>
            <!-- Буква внутри щита -->
            <text x="12" y="12" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="white" stroke="#2196F3" stroke-width="0.6">${letter}</text>
        </svg>
    `;
    };

    appIcon.innerHTML = createShieldIcon(letterOnShield);

    const validateForm = () => {
        const isEmailValid = validateEmail(emailInput.value);
        const isPasswordValid = validatePassword(passwordInput.value);

        // Показываем/скрываем ошибки email
        emailError.style.display = !isEmailValid && emailInput.value ? "block" : "none";
        emailInput.classList.toggle("error", !isEmailValid && emailInput.value);
        emailInput.classList.toggle("success", isEmailValid);

        // Показываем/скрываем ошибки пароля
        passwordError.style.display = !isPasswordValid && passwordInput.value ? "block" : "none";
        passwordInput.classList.toggle("error", !isPasswordValid && passwordInput.value);
        passwordInput.classList.toggle("success", isPasswordValid);

        // Активируем/деактивируем кнопку входа
        loginButton.disabled = !(isEmailValid && isPasswordValid);

        return isEmailValid && isPasswordValid;
    };

    emailInput.addEventListener("input", validateForm);
    passwordInput.addEventListener("input", validateForm);

    // Обработчик переключения видимости пароля
    togglePassword.addEventListener("click", () => {
        const type = passwordInput.getAttribute("type") === "password" ? "text" : "password";
        passwordInput.setAttribute("type", type);
        togglePassword.querySelector("img").style.opacity = type === "password" ? "0.6" : "1";
    });


    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        if (!validateForm()) {
            return;
        }

        loginButton.disabled = true;
        loginButton.textContent = "Вход...";
        loginStatus.textContent = "";

        try {
            const authData = await pb.collection("users").authWithPassword(
                emailInput.value,
                passwordInput.value
            );

            if (authData.token) {
                userInfoSpan.textContent = authData.record.email;
                showMainContent();
                addLogoutListener();
                await initApp();
            }
        } catch (error) {
            console.error("Ошибка авторизации:", error);
            if(error.status === 400) {
                loginStatus.textContent = "Неверный email или пароль";
                loginStatus.style.color = "red";
            } else if(error.status === 403) {
                loginStatus.textContent = "Пользователь не верифицирован";
                loginStatus.style.color = "red";
            } else {
                loginStatus.textContent = error.message;
                loginStatus.style.color = "red";
                };
        } finally {
            loginButton.textContent = "Войти";
            loginButton.disabled = false;
        }
    });

    // Начальная валидация
    validateForm();
};

export default login;


const register = () => {
    const registrationContainer = document.getElementById("registrationContainer");

    registrationContainer.innerHTML = `
        <form id="registrationForm" class="show">
            <div class="form-group">
                <label for="email_reg">Электронная почта</label>
                <input type="email" id="email_reg" class="form-control" placeholder="Введите ваш email" autocomplete="email">
                <div class="error-block">
                    <div id="emailError_reg" class="error-message">Введите корректный email</div>
                </div>
            </div>
            <div class="form-group">
                <label for="name">Имя</label>
                <input type="text" id="name" name="name" class="form-control" placeholder="Введите ваше имя" autocomplete="username">
                <div class="error-block">
                    <div id="nameError" class="error-message">Имя не должно быть пустым</div>
                </div>
            </div>
            <div class="form-group">
                <label for="password_reg">Пароль</label>
                <div class="password-wrapper">
                    <input type="password" id="password_reg" class="form-control" placeholder="Введите пароль" autocomplete="current-password">
                    <button type="button" id="toggleRegPassword" class="password-toggle">
                        <img class="button_visible" src="/assets/icons/visibility_material.svg" alt="visible">
                    </button>
                </div>
                <div class="error-block">
                    <div id="passwordError_reg" class="error-message">Пароль должен содержать минимум 8 символов</div>
                </div>
            </div>
            <div class="form-group">
                <label for="password-repeat">Проверка пароля</label>
                <div class="password-wrapper">
                    <input type="password" id="password-repeat" class="form-control" placeholder="Повторите пароль" autocomplete="current-password">
                    <button type="button" id="toggleRegRepeatPassword" class="password-toggle">
                        <img class="button_visible" src="/assets/icons/visibility_material.svg" alt="visible">
                    </button>
                </div>
                <div class="error-block">
                    <div id="passwordRepeatError_reg" class="error-message">Пароль не совпадает</div>
                </div>
            </div>
            <div id="registrationStatus" class="status-message"></div>
            <button type="submit" class="reg-button" id="regButton" style="margin-bottom: 24px;" disabled>Зарегистрироваться</button>
        </form>
    `;

    const emailRegInput = document.getElementById("email_reg");
    const nameInput = document.getElementById("name");
    const passwordRegInput = document.getElementById("password_reg");
    const passwordRepeatInput = document.getElementById("password-repeat");
    const toggleRegPassword = document.getElementById("toggleRegPassword");
    const toggleRegRepeatPassword = document.getElementById("toggleRegRepeatPassword");
    const emailRegError = document.getElementById("emailError_reg");
    const nameError = document.getElementById("nameError");
    const passwordRegError = document.getElementById("passwordError_reg");
    const passwordRepeatError = document.getElementById("passwordRepeatError_reg");
    const regStatus = document.getElementById("registrationStatus");
    const regButton = document.getElementById("regButton");
    const regForm = document.getElementById("registrationForm");

    let nameTouched = false;

    const validateRegForm = () => {
        const isEmailValid = validateEmail(emailRegInput.value);
        const isPasswordValid = validatePassword(passwordRegInput.value);
        const isNameValid = nameInput.value.trim().length >= 2;
        const isPasswordRepeatValid =
            passwordRepeatInput.value.length > 0 &&
            passwordRegInput.value === passwordRepeatInput.value;

        // Показываем/скрываем ошибки email
        emailRegError.style.display = !isEmailValid && emailRegInput.value ? "block" : "none";
        emailRegInput.classList.toggle("error", !isEmailValid && emailRegInput.value);
        emailRegInput.classList.toggle("success", isEmailValid);

        // Показываем/скрываем ошибки name
        nameError.style.display = nameTouched && !isNameValid ? "block" : "none";
        nameInput.classList.toggle("error", nameTouched && !isNameValid);
        nameInput.classList.toggle("success", nameTouched && isNameValid);

        // Показываем/скрываем ошибки пароля
        passwordRegError.style.display = !isPasswordValid && passwordRegInput.value ? "block" : "none";
        passwordRegInput.classList.toggle("error", !isPasswordValid && passwordRegInput.value);
        passwordRegInput.classList.toggle("success", isPasswordValid);

        // Показываем/скрываем ошибки повторения пароля
        passwordRepeatError.style.display = !isPasswordRepeatValid && passwordRepeatInput.value ? "block" : "none";
        passwordRepeatInput.classList.toggle("error", !isPasswordRepeatValid && passwordRepeatInput.value);
        passwordRepeatInput.classList.toggle("success", isPasswordRepeatValid);

        // Активируем/деактивируем кнопку регистрации
        regButton.disabled = !(isEmailValid && isPasswordValid && isNameValid && isPasswordRepeatValid);

        return isEmailValid && isPasswordValid && isNameValid && isPasswordRepeatValid;
    };

    // Обработчики валидации
    emailRegInput.addEventListener("input", validateRegForm);

    nameInput.addEventListener("blur", () => {
        nameTouched = true;
        validateRegForm();
    });

    nameInput.addEventListener("input", () => {
        if (nameTouched) {
            validateRegForm();
        }
    });

    passwordRegInput.addEventListener("input", validateRegForm);
    passwordRepeatInput.addEventListener("input", validateRegForm);

    // Обработчики переключения видимости пароля
    toggleRegPassword.addEventListener("click", () => {
        const type = passwordRegInput.getAttribute("type") === "password" ? "text" : "password";
        passwordRegInput.setAttribute("type", type);
        toggleRegPassword.querySelector("img").style.opacity = type === "password" ? "0.6" : "1";
    });

    toggleRegRepeatPassword.addEventListener("click", () => {
        const type = passwordRepeatInput.getAttribute("type") === "password" ? "text" : "password";
        passwordRepeatInput.setAttribute("type", type);
        toggleRegRepeatPassword.querySelector("img").style.opacity = type === "password" ? "0.6" : "1";
    });

    regForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        if (!validateRegForm()) {
            return;
        }

        regButton.disabled = true;
        regButton.textContent = "Регистрация...";
        regStatus.textContent = "";

        try {
            const user = await pb.collection("users").create({
                email: emailRegInput.value,
                name: nameInput.value,
                password: passwordRegInput.value,
                passwordConfirm: passwordRepeatInput.value,
                role: "viewer",
                verified: false
            });

            if(user.id) {
                regStatus.textContent = "Регистрация прошла успешно. После подтверждения администратором вы сможете войти.";
                regStatus.style.color = "green";
            } else {
                regStatus.textContent =  user.message;
                regStatus.style.color = "red";
                }

        } catch (error) {
            console.error("Ошибка регистрации:", error);
        } finally {
            regButton.textContent = "Зарегистрироваться";
            regButton.disabled = false;
            passwordRegInput.value = "";
            passwordRepeatInput.value = "";
        }
    });

    validateRegForm();
};


register();
switchForms();